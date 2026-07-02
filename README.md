# Grim Harvest — 收割之夜

网页版幸存者类动作 Roguelite。你是流浪收割者，在收割之夜生存 12 分钟，击败午夜降临的死亡骑士。

**特色**

- **神明祝福构筑**：四位神明（死神/火神/雷神/守护）的技能池 + 六条双神祝福，基于"事件钩子 + 状态黑板"的可组合技能引擎
- **灵魂过熟**：击杀掉落的灵魂放置过久会腐熟成怨灵反噬——收割是义务，不是扫地
- **神谕实况**：诸神全程观赏你的收割之夜并实时吐槽
- **种子挑战**：`?seed=xxx` 复现同一局，和朋友比谁活得久
- 局外祭坛商店永久成长（存档在浏览器本地）

**操作**：WASD / 方向键移动，武器自动攻击，Esc 暂停。

## 开发

```bash
npm install
npm run dev    # 本地开发
npm test       # 逻辑层单测 + 平衡护栏
npm run build  # 产物在 dist/
```

美术素材由 `tools/gen_assets.py` 调 Gemini API 预生成（需 `GEMINI_API_KEY` 环境变量），特效与 UI 为程序化绘制，音效为 WebAudio 合成。

## 部署

push 到 main 自动经 GitHub Actions 构建并发布到 GitHub Pages。
