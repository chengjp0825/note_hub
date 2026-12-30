import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

function git(...args) {
  return execFileSync('git', ['--no-optional-locks', '-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
}

const base = git('rev-parse', '--verify', 'HEAD').trim();
const worker = /^(?:detached-)?nh-/;
const checkedOut = new Set();
const trees = git('worktree', 'list', '--porcelain', '--expire', 'now').trimEnd().split('\n\n');

function unmerged(head) {
  return git('rev-list', '--count', base + '..' + head).trim();
}

console.log('相对当前 HEAD', base.slice(0, 10), '只读检查 nh-* 工作树和本地分支');
let workers = 0;
let branches = 0;
for (const tree of trees) {
  const [location, ...fields] = tree.split('\n');
  const path = location.slice('worktree '.length);
  const branch = fields.find(line => line.startsWith('branch '))?.slice('branch '.length);
  if (branch) checkedOut.add(branch);
  if (!worker.test(basename(path)) && !worker.test(basename(branch ?? ''))) continue;

  workers++;
  const head = fields.find(line => line.startsWith('HEAD '))?.slice(5);
  const locked = fields.some(line => /^locked( |$)/.test(line));
  console.log(path, branch?.slice('refs/heads/'.length) ?? '分离 HEAD', locked ? '已锁定' : '');
  if (!head || fields.some(line => /^prunable( |$)/.test(line))) {
    console.error('  工作树不可用，需单独核查');
    process.exitCode = 1;
    continue;
  }
  // 用 NUL 分隔路径，关闭重命名检测，避免将来源路径当作独立的状态记录。
  const files = git('-C', path, 'status', '--porcelain=v1', '-z', '--no-renames', '-uall', '--ignored=matching')
    .split('\0').filter(Boolean);
  const unknown = files.filter(entry => entry.startsWith('?? ')).length;
  const ignored = files.filter(entry => entry.startsWith('!! ')).map(entry => entry.slice(3));
  console.log('  未合入提交', unmerged(head), '已跟踪变更', files.length - unknown - ignored.length, '未跟踪', unknown);
  if (ignored.length) console.log('  忽略项', ignored.join('、'));
}

// Orca 移除分离 HEAD 的工作树时，可能另建 detached-nh-* 分支保存快照。
for (const row of git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads').trimEnd().split('\n')) {
  const [ref, head] = row.split(' ');
  if (checkedOut.has(ref) || !worker.test(basename(ref))) continue;
  branches++;
  console.log(ref.slice('refs/heads/'.length), '未检出，未合入提交', unmerged(head));
}
console.log('匹配工作树', workers, '未检出分支', branches);
