# Getti

A pixel dog that lives at the edge of your browser and keeps your yearly goals.

一只住在浏览器边上的像素小狗，陪你把一年的目标一格一格充满。

**[Try the live demo · 在线试玩](https://might233.github.io/getti/)** — no install needed.

![Getti's panel open on a web page](docs/demo.png)

## What it does

- **A pet, not a tab.** Getti rests at the bottom edge of every page with half his head showing. Now and then he climbs out for a stroll. Hover and he comes out; click and the panel opens. You never leave the page you are on.
- **Three levels of goals.** A yearly goal splits into level 2 and level 3 goals. A goal is finished once, or by doing it a number of times.
- **Charging.** Each click adds fuel to that goal's rocket. Goals with sub-goals are charged by them. A full rocket launches.
- **Feedback on every click.** Confetti across the page, a rocket launch when a goal completes, a daily check-in, a forgiving streak (only two missed days in a row end it) and a map of the year.
- **Chinese and English.**

| Resting | Launch |
| --- | --- |
| ![Getti resting at the bottom edge](docs/resting.png) | ![A rocket launching over the page](docs/launch.png) |

## Install

Getti is a Chrome extension (Manifest V3) and is not on the Chrome Web Store yet.

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the `extension` folder.
4. Refresh any tabs that were already open.

Chrome will say the extension can read and change data on all websites. That is what lets Getti appear on every page. He does not read page content, and your goals stay in the browser's local storage: nothing is sent anywhere.

## 安装

1. 下载或克隆本仓库。
2. 打开 `chrome://extensions`，开启“开发者模式”。
3. 点“加载已解压的扩展程序”，选择 `extension` 文件夹。
4. 刷新已经打开的标签页。

Chrome 会提示扩展可以读取和更改所有网站上的数据，这是小狗能出现在每个网页上的原因。它不读取网页内容，目标只保存在浏览器本地，不会上传。

## Project layout

| Path | What it is |
| --- | --- |
| `extension/` | The extension. Plain JavaScript, no build step. |
| `extension/pet.js` | Getti on the page: resting, strolling, speech, celebrations. |
| `extension/popup.*` | The panel: today, goals, year, settings. Also the toolbar popup. |
| `extension/core.js` | Goal model, storage, streaks and strings. |
| `index.html`, `demo/` | The live demo: the same code on a plain web page. |
| `tests/` | `node tests/core.test.js "$PWD/extension/core.js"` |

## Credits

Pixel font: [Fusion Pixel Font](https://github.com/TakWolf/fusion-pixel-font), SIL Open Font License (see `extension/fonts/OFL.txt`).
