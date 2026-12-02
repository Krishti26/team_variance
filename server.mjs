import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const root = fileURLToPath(new URL('.', import.meta.url));
const publicDir = resolve(root, 'public');
const dbPath = resolve(root, process.env.DB_PATH || 'data/leadzam.sqlite');
import { mkdirSync } from 'node:fs';
mkdirSync(resolve(dbPath, '..'), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(`PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS organizations(id TEXT PRIMARY KEY,name TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS templates(id TEXT PRIMARY KEY,org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',permissions TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(org_id,name));
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,template_id TEXT REFERENCES templates(id) ON DELETE SET NULL,is_owner INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS leads(id TEXT PRIMARY KEY,org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,name TEXT NOT NULL,company TEXT NOT NULL DEFAULT '',email TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'New',source TEXT NOT NULL DEFAULT 'Website',notes TEXT NOT NULL DEFAULT '',assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS leads_org_idx ON leads(org_id); CREATE INDEX IF NOT EXISTS leads_owner_idx ON leads(org_id,assigned_to);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at INTEGER NOT NULL);`);

const allPerms = { view: true, create: true, edit: true, delete: true, export: true, assign: true, visibility: 'all' };
const callerPerms = { view: true, create: false, edit: true, delete: false, export: false, assign: false, visibility: 'assigned' };
const seniorPerms = { view: true, create: true, edit: true, delete: false, export: false, assign: false, visibility: 'assigned' };
function seed() {
  if (db.prepare('SELECT count(*) AS n FROM organizations').get().n) return;
  const orgs = [['org-northstar','Northstar Realty'],['org-lumen','Lumen Studio']];
  const addOrg = db.prepare('INSERT INTO organizations(id,name) VALUES(?,?)');
  const addTpl = db.prepare('INSERT INTO templates(id,org_id,name,description,permissions) VALUES(?,?,?,?,?)');
  const addUser = db.prepare('INSERT INTO users(id,org_id,name,email,password_hash,template_id,is_owner) VALUES(?,?,?,?,?,?,?)');
  const addLead = db.prepare('INSERT INTO leads(id,org_id,name,company,email,phone,status,source,notes,assigned_to) VALUES(?,?,?,?,?,?,?,?,?,?)');
  const hash = p => scryptSync(p, 'leadzam-demo-salt-v1', 64).toString('hex');
  for (const o of orgs) addOrg.run(...o);
  const templates = [
    ['tpl-north-junior','org-northstar','Junior Caller','Works a personal queue with no export or deletion.',callerPerms],
    ['tpl-north-senior','org-northstar','Senior Caller','Creates and edits assigned leads.',seniorPerms],
    ['tpl-north-manager','org-northstar','Manager','Organisation-wide lead operations.',allPerms],
    ['tpl-lumen-team','org-lumen','Studio Team','Lumen team access, limited to assigned leads.',{...seniorPerms}]
  ];
  for (const t of templates) addTpl.run(t[0],t[1],t[2],t[3],JSON.stringify(t[4]));
  const users = [
    ['u-owner','org-northstar','Avery Morgan','owner@northstar.demo','demo-owner','',1],
    ['u-junior','org-northstar','Sam Rivera','junior@northstar.demo','demo-junior','tpl-north-junior',0],
    ['u-senior','org-northstar','Jordan Lee','senior@northstar.demo','demo-senior','tpl-north-senior',0],
    ['u-manager','org-northstar','Taylor Chen','manager@northstar.demo','demo-manager','tpl-north-manager',0],
    ['u-lumen-owner','org-lumen','Riley Patel','owner@lumen.demo','demo-lumen','',1],
    ['u-lumen-user','org-lumen','Morgan Blake','team@lumen.demo','demo-team','tpl-lumen-team',0]
  ];
  for (const u of users) addUser.run(u[0],u[1],u[2],u[3],hash(u[4]),u[5] || null,u[6]);
  const leads = [
    ['l-01','org-northstar','Priya Kapoor','Mango Technologies','priya@mango.example','+1 415 555 0142','Qualified','Referral','Interested in a 20-seat plan.','u-junior'],
    ['l-02','org-northstar','Ethan Cole','Northwind Health','ethan@northwind.example','+1 415 555 0185','New','Website','Requested a product demo.','u-junior'],
    ['l-03','org-northstar','Amara Okafor','Brightline Labs','amara@brightline.example','+1 415 555 0129','Contacted','LinkedIn','Follow up next Tuesday.','u-senior'],
    ['l-04','org-northstar','Noah Kim','Fieldwork Co.','noah@fieldwork.example','+1 415 555 0176','Proposal','Event','Proposal sent for review.','u-manager'],
    ['l-05','org-northstar','Sofia Andersson','Atlas & Co.','sofia@atlas.example','+1 415 555 0118','New','Website','Needs pricing details.','u-manager'],
    ['l-06','org-lumen','Jamie Foster','Paper Crane','jamie@papercrane.example','+1 312 555 0150','New','Referral','Looking for a studio partnership.','u-lumen-user']
  ];
  for (const l of leads) addLead.run(...l);
}
seed();

const getUser = db.prepare(`SELECT u.*,o.name AS org_name,t.name AS template_name,t.permissions FROM users u JOIN organizations o ON o.id=u.org_id LEFT JOIN templates t ON t.id=u.template_id WHERE u.id=?`);
const sessionMaxAge = 60 * 60 * 12;
const mime = { '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml' };
function json(res,status,data,headers={}) { res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(data)); }
function publicUser(u) { return {id:u.id,name:u.name,email:u.email,orgId:u.org_id,orgName:u.org_name,isOwner:!!u.is_owner,templateId:u.template_id,templateName:u.template_name,permissions:u.is_owner?allPerms:(u.permissions?JSON.parse(u.permissions):{})}; }
function parseCookies(h='') { return Object.fromEntries(h.split(';').map(x=>x.trim().split('=').map(decodeURIComponent)).filter(x=>x.length===2)); }
function readBody(req) { return new Promise((resolve,reject)=>{let s='';req.on('data',c=>{s+=c;if(s.length>20000){reject(new Error('Request too large'));req.destroy();}});req.on('end',()=>{try{resolve(s?JSON.parse(s):{});}catch{reject(new Error('Invalid JSON'));}});req.on('error',reject);}); }
function current(req) { const token=parseCookies(req.headers.cookie||'').session;if(!token)return null;const hash=createHash('sha256').update(token).digest('hex');const row=db.prepare('SELECT user_id,expires_at FROM sessions WHERE token_hash=?').get(hash);if(!row||row.expires_at<Date.now()){if(row)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash);return null;}return getUser.get(row.user_id)||null; }
function requireUser(u) { if(!u)throw Object.assign(new Error('Please sign in to continue.'),{status:401});return u; }
function requireOwner(u) { requireUser(u);if(!u.is_owner)throw Object.assign(new Error('Only the organisation owner can manage team access.'),{status:403}); }
function permissions(u) { return u.is_owner?allPerms:(u.permissions?JSON.parse(u.permissions):{}); }
function requirePerm(u,key) { requireUser(u);if(!permissions(u)[key])throw Object.assign(new Error('Your permission template does not allow this action.'),{status:403}); }
function leadFor(u,id) { const l=db.prepare('SELECT * FROM leads WHERE id=? AND org_id=?').get(id,u.org_id);if(!l)throw Object.assign(new Error('Lead not found.'),{status:404});if(!u.is_owner&&permissions(u).visibility==='assigned'&&l.assigned_to!==u.id)throw Object.assign(new Error('This lead is outside your assigned queue.'),{status:404});return l; }
function leadRows(u,q='') { const p=permissions(u);const where=['l.org_id=?'];const args=[u.org_id];if(!u.is_owner&&p.visibility==='assigned'){where.push('l.assigned_to=?');args.push(u.id);}if(q){where.push('(lower(l.name) LIKE ? OR lower(l.company) LIKE ? OR lower(l.email) LIKE ?)');let term='%'+q.toLowerCase()+'%';args.push(term,term,term);}return db.prepare('SELECT l.*,u.name AS assignee_name FROM leads l LEFT JOIN users u ON u.id=l.assigned_to WHERE '+where.join(' AND ')+' ORDER BY l.updated_at DESC').all(...args); }
function cleanLead(b,u,existing={}) { const text=(k,max)=>String(b[k]??existing[k]??'').trim().slice(0,max);const status=text('status',24)||'New';if(!['New','Contacted','Qualified','Proposal','Won','Lost'].includes(status))throw Object.assign(new Error('Choose a valid lead status.'),{status:400});let assignee=b.assignedTo??existing.assigned_to??u.id;if(!permissions(u).assign&&!u.is_owner)assignee=existing.assigned_to??u.id;if(assignee&&!db.prepare('SELECT id FROM users WHERE id=? AND org_id=?').get(assignee,u.org_id))throw Object.assign(new Error('Assignee must belong to your organisation.'),{status:400});return {name:text('name',120),company:text('company',120),email:text('email',180),phone:text('phone',40),status,source:text('source',60)||'Other',notes:text('notes',1000),assigned_to:assignee||null}; }
function csvCell(x) { let s=String(x??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'; }

async function handle(req,res) {
  const url=new URL(req.url,'http://localhost');const path=url.pathname;const method=req.method;const u=current(req);
  if(path.startsWith('/api/')) {
    if(method==='GET'&&path==='/api/health')return json(res,200,{ok:true});
    if(method==='POST'&&path==='/api/login') {const b=await readBody(req);const who=db.prepare('SELECT id,password_hash FROM users WHERE lower(email)=lower(?)').get(String(b.email||''));const supplied=Buffer.from(scryptSync(String(b.password||''),'leadzam-demo-salt-v1',64).toString('hex'));const expected=Buffer.from(who?.password_hash||'0'.repeat(128));if(!timingSafeEqual(supplied,expected))return json(res,401,{error:'Email or password is incorrect.'});const token=randomBytes(32).toString('base64url');const th=createHash('sha256').update(token).digest('hex');db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(th,who.id,Date.now()+sessionMaxAge*1000);return json(res,200,{user:publicUser(getUser.get(who.id))},{'Set-Cookie':'session='+encodeURIComponent(token)+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+sessionMaxAge});}
    if(method==='POST'&&path==='/api/logout'){if(u){const token=parseCookies(req.headers.cookie||'').session;db.prepare('DELETE FROM sessions WHERE token_hash=?').run(createHash('sha256').update(token).digest('hex'));}return json(res,200,{ok:true},{'Set-Cookie':'session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});}
    if(method==='GET'&&path==='/api/me') {requireUser(u);return json(res,200,{user:publicUser(u)});}
    if(method==='GET'&&path==='/api/team') {requireOwner(u);const rows=db.prepare('SELECT u.id,u.name,u.email,u.template_id,u.is_owner,t.name AS template_name FROM users u LEFT JOIN templates t ON t.id=u.template_id WHERE u.org_id=? ORDER BY u.is_owner DESC,u.name').all(u.org_id);return json(res,200,{team:rows.map(x=>({...x,isOwner:!!x.is_owner,templateId:x.template_id,templateName:x.template_name}))});}
    if(method==='GET'&&path==='/api/assignees') {requirePerm(u,'assign');const rows=db.prepare('SELECT id,name FROM users WHERE org_id=? ORDER BY name').all(u.org_id);return json(res,200,{team:rows});}
    if(method==='GET'&&path==='/api/templates') {requireOwner(u);return json(res,200,{templates:db.prepare('SELECT id,name,description,permissions,updated_at FROM templates WHERE org_id=? ORDER BY name').all(u.org_id).map(x=>({...x,permissions:JSON.parse(x.permissions)}))});}
    if(method==='POST'&&path==='/api/templates') {requireOwner(u);const b=await readBody(req);const name=String(b.name||'').trim().slice(0,60);if(!name)throw Object.assign(new Error('Give the permission template a name.'),{status:400});const id='tpl-'+randomBytes(10).toString('hex');const p=b.permissions||{};const safe={view:!!p.view,create:!!p.create,edit:!!p.edit,delete:!!p.delete,export:!!p.export,assign:!!p.assign,visibility:p.visibility==='all'?'all':'assigned'};try{db.prepare('INSERT INTO templates(id,org_id,name,description,permissions) VALUES(?,?,?,?,?)').run(id,u.org_id,name,String(b.description||'').slice(0,200),JSON.stringify(safe));}catch(e){if(String(e).includes('UNIQUE'))throw Object.assign(new Error('A template with that name already exists.'),{status:409});throw e;}return json(res,201,{id});}
    const tplMatch=path.match(/^\/api\/templates\/([^/]+)$/);if(tplMatch&&method==='PUT'){requireOwner(u);const id=decodeURIComponent(tplMatch[1]);const old=db.prepare('SELECT id FROM templates WHERE id=? AND org_id=?').get(id,u.org_id);if(!old)throw Object.assign(new Error('Template not found.'),{status:404});const b=await readBody(req);const name=String(b.name||'').trim().slice(0,60);if(!name)throw Object.assign(new Error('Give the permission template a name.'),{status:400});const p=b.permissions||{};const safe={view:!!p.view,create:!!p.create,edit:!!p.edit,delete:!!p.delete,export:!!p.export,assign:!!p.assign,visibility:p.visibility==='all'?'all':'assigned'};db.prepare('UPDATE templates SET name=?,description=?,permissions=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND org_id=?').run(name,String(b.description||'').slice(0,200),JSON.stringify(safe),id,u.org_id);return json(res,200,{ok:true});}
    const assignMatch=path.match(/^\/api\/team\/([^/]+)\/template$/);if(assignMatch&&method==='PUT'){requireOwner(u);const id=decodeURIComponent(assignMatch[1]);if(id===u.id)throw Object.assign(new Error('You cannot change the owner account.'),{status:403});const target=db.prepare('SELECT id,is_owner FROM users WHERE id=? AND org_id=?').get(id,u.org_id);if(!target||target.is_owner)throw Object.assign(new Error('Team member not found.'),{status:404});const b=await readBody(req);if(!db.prepare('SELECT id FROM templates WHERE id=? AND org_id=?').get(b.templateId,u.org_id))throw Object.assign(new Error('Choose a template in your organisation.'),{status:400});db.prepare('UPDATE users SET template_id=? WHERE id=? AND org_id=?').run(b.templateId,id,u.org_id);return json(res,200,{ok:true});}
    if(method==='GET'&&path==='/api/leads'){requirePerm(u,'view');const leads=leadRows(u,String(url.searchParams.get('q')||'').slice(0,100));return json(res,200,{leads});}
    if(method==='GET'&&path==='/api/leads/export.csv'){requirePerm(u,'export');const rows=leadRows(u);const header=['Name','Company','Email','Phone','Status','Source','Assigned to','Notes'];const lines=[header,...rows.map(l=>[l.name,l.company,l.email,l.phone,l.status,l.source,l.assignee_name,l.notes])].map(r=>r.map(csvCell).join(',')).join('\r\n');res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="leads.csv"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end('\uFEFF'+lines);}
    if(method==='POST'&&path==='/api/leads'){requirePerm(u,'create');const b=await readBody(req);const l=cleanLead(b,u);if(!l.name)throw Object.assign(new Error('Lead name is required.'),{status:400});if(!permissions(u).assign&&!u.is_owner)l.assigned_to=u.id;const id='l-'+randomBytes(10).toString('hex');db.prepare('INSERT INTO leads(id,org_id,name,company,email,phone,status,source,notes,assigned_to) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,u.org_id,l.name,l.company,l.email,l.phone,l.status,l.source,l.notes,l.assigned_to);return json(res,201,{id});}
    const leadMatch=path.match(/^\/api\/leads\/([^/]+)$/);if(leadMatch){const id=decodeURIComponent(leadMatch[1]);if(method==='PUT'){requirePerm(u,'edit');const old=leadFor(u,id);const b=await readBody(req);const l=cleanLead(b,u,old);if(!l.name)throw Object.assign(new Error('Lead name is required.'),{status:400});db.prepare('UPDATE leads SET name=?,company=?,email=?,phone=?,status=?,source=?,notes=?,assigned_to=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND org_id=?').run(l.name,l.company,l.email,l.phone,l.status,l.source,l.notes,l.assigned_to,id,u.org_id);return json(res,200,{ok:true});}if(method==='DELETE'){requirePerm(u,'delete');leadFor(u,id);db.prepare('DELETE FROM leads WHERE id=? AND org_id=?').run(id,u.org_id);return json(res,200,{ok:true});}}
    return json(res,404,{error:'API route not found.'});
  }
  if(method!=='GET')return json(res,405,{error:'Method not allowed.'});
  const rel=path==='/'?'index.html':path.replace(/^\/+/, '');const file=resolve(publicDir,rel);if(!file.startsWith(publicDir+'\\')&&!file.startsWith(publicDir+'/'))return json(res,404,{error:'Not found.'});if(!existsSync(file))return json(res,404,{error:'Not found.'});res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"});res.end(readFileSync(file));
}
const server=http.createServer(async(req,res)=>{try{await handle(req,res);}catch(e){json(res,e.status||500,{error:e.status?e.message:'Something went wrong. Please try again.'});}});
server.listen(Number(process.env.PORT||3000),'127.0.0.1',()=>console.log('Team Variance CRM is running at http://localhost:'+Number(process.env.PORT||3000)));
