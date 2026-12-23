export async function api(action, extra = {}) {
  const res = await fetch('/api/desk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...extra }),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(Error(data.error), { status: res.status });
  return data;
}
export async function publicData(id) {
  const res = await fetch('/api/public' + (id ? '?id=' + encodeURIComponent(id) : ''));
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
