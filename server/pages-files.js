import library from './generated.js';
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function pagesLibrary(env, url) {
  return {
    ...library,
    database: env.DATABASE_MATERIALS === '1',
    async read(item) {
      const res = await env.ASSETS.fetch(new URL('/course-data/' + item.asset, url).href);
      if (!res.ok) throw Error('课程文件读取失败');
      const key = await crypto.subtle.importKey('raw', decode(item.key), 'AES-GCM', false, ['decrypt']);
      const data = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: decode(item.iv) },
        key,
        await res.arrayBuffer(),
      );
      return new TextDecoder().decode(data);
    },
  };
}
