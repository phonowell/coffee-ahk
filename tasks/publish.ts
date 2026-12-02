import { execChecked } from './exec-checked.js'

const MAIN_BRANCH = 'main'

/** 检查 Git 工作区是否干净 */
const ensureCleanWorkingTree = async (): Promise<void> => {
  const status = await execChecked('git status --short')
  if (status) {
    throw new Error('存在未提交的文件，请先提交所有更改')
  }
}

/** 升级版本号并创建 Git tag（npm version 自动 commit + tag v0.0.x） */
const bumpVersion = async (): Promise<string> => {
  const version = await execChecked('npm version patch')
  if (!/^v\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('未能获取到合法版本号')
  }
  return version
}

/** 推送代码和 tag 到远程仓库，触发 release workflow */
const pushToRemote = async (version: string): Promise<void> => {
  await execChecked(`git push --atomic origin ${MAIN_BRANCH} refs/tags/${version}`)
}

export default async () => {
  // 确保工作区干净
  await ensureCleanWorkingTree()
  if ((await execChecked('git branch --show-current')) !== MAIN_BRANCH) {
    throw new Error(`请在 ${MAIN_BRANCH} 分支发布`)
  }

  // 执行构建（预检，失败则不推 tag）
  await execChecked('pnpm build')

  // 升级版本号并打 tag
  const version = await bumpVersion()

  // 推送到远程仓库，由 .github/workflows/release.yml 完成 npm publish + GitHub Release
  await pushToRemote(version)

  console.log(`已推送 ${version}，等待 GitHub Actions 完成发布`)
}
