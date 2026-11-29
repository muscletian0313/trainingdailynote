# 日训记

微信小程序「日训记」：面向力量训练人群的训练计划、训练记录、饮食和身体数据管理工具。

## 技术栈

- Taro 4.1.9
- React 18
- TypeScript
- Zustand
- SCSS Modules
- 微信云开发

## 本地开发

```powershell
npm install
npm.cmd run dev:weapp
```

使用微信开发者工具导入项目根目录，编译目录为 `dist/`。

## 构建与检查

```powershell
npm.cmd run build:weapp

$env:TARO_OUTPUT_DIR = 'dist-h5'
npm.cmd run build:h5

node node_modules/typescript/bin/tsc --noEmit
```

微信小程序构建成功后再上传体验版：

```powershell
node scripts/upload.js 1.0.370 "本次改动说明"
```

上传会生成真机预览二维码 `preview-qrcode.jpg`。

## 目录

- `src/pages/`：训练首页、计划、训练中、统计和我的
- `src/subpackages/diet/`：饮食记录与食物选择
- `src/subpackages/misc/`：身体数据、动作详情、引导和训练结果
- `src/subpackages/template/`：训练模板详情
- `src/store/`：本地状态与持久化
- `src/utils/`：训练计算、备份、分享和平台工具
- `文档/`：交接说明、开发约定和动作资料

## 数据与凭据

- 用户数据默认保存在本机，并通过微信云开发进行备份。
- `.auth/` 内含微信小程序上传私钥，已被 Git 忽略，禁止提交或外传。
- `node_modules/`、`dist/`、`dist-h5/`、预览目录、临时目录和 Trae 历史记忆只保留在本机。
