import serverHandler from '../server.mjs';

export default function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const route = url.searchParams.get('__path');
  if (route) {
    url.searchParams.delete('__path');
    req.url = route + (url.search ? `?${url.searchParams}` : '');
  }
  return serverHandler(req, res);
}
