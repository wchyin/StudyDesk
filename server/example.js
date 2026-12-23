import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { scan } from './files.js';

const dest = 'courses/discrete';
if (existsSync(dest) || scan().courses.some((c) => c.id === 'discrete')) {
  console.log('目录或课程 ID 已存在，保留现有资料。');
} else {
  mkdirSync('courses', { recursive: true });
  cpSync('examples/discrete', dest, { recursive: true, force: false, errorOnExist: true });
  console.log('已加入离散数学示例，编辑 courses/discrete/course.json 即可修改清单。');
}
