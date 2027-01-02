// 电脑上能替用户回答的命令行 AI：话会发给谁、怎么登录、怎么更新。名字由本机服务给出。
export const tools={
  claude:{to:' Claude',login:'claude',update:'claude update',
    terms:'用我自己的账号和额度发给 Claude。发出去就收不回来，保存多久由我的 Claude 账号设置决定。'},
  codex:{to:' OpenAI',login:'codex login',update:'codex update',
    terms:'用我自己的账号和额度发给 OpenAI，Codex 还会带上我写给它的 AGENTS.md。发出去就收不回来，保存多久由我的 OpenAI 账号设置决定。'},
  opencode:{to:'你在 OpenCode 里选的模型',login:'opencode auth login',update:'opencode upgrade',
    terms:'发给我在 OpenCode 里选的模型，OpenCode 1.x 还会带上我写给它的 AGENTS.md。发出去就收不回来，怎么保存由那家模型服务决定，有些免费模型会拿去训练。'}
};
