import { api, publicData } from './api.js';
import { quiz } from './reader.js';
import { titles } from './templates.js';
const params = new URLSearchParams(location.search);
const guest = params.has('share');
const id = params.get('id');
if (guest) document.querySelector('#back').href = '/?share#materials';
const title = document.querySelector('#title');
try {
  if (!id) throw Error('缺少题库编号');
  const item = guest ? await publicData(id) : await api('read', { id });
  if (!['mock', 'practice'].includes(item.kind)) throw Error('请从课程资料打开练习或模拟卷');
  document.title = item.name + ' · 学习工作台';
  title.textContent = item.name;
  document.querySelector('#mode').textContent =
    titles[item.kind] + (guest ? ' · 访客模式' : ' · 个人学习');
  quiz(document.querySelector('#paper'), item, guest);
} catch (e) {
  title.textContent = e.status === 401 ? '请返回工作台登录后再答题' : e.message;
}
new BroadcastChannel('desk').onmessage = (e) => {
  if (!guest && e.data === 'logout') {
    document.body.replaceChildren();
    location.replace('/');
  }
};
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
