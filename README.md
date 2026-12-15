# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## 83 屆訂正功能的 Preview 驗證

83 屆 Vercel 專案的 Preview 使用獨立 Firebase 測試專案。測試專案開啟匿名登入，設定教師測試帳號與 Firestore 讀寫規則，並以虛構名單、作業及錢幣餘額驗證。

| Preview 環境變數 | 設定內容 |
| --- | --- |
| `VITE_CLASS_SITE` | `jg83` |
| `VITE_JG83_PREVIEW_FIREBASE_CONFIG` | 測試專案的 Firebase Web 設定 JSON |
| `JG83_PREVIEW_PROJECT_ID` | 同一測試專案的 Project ID |
| `JG83_FIREBASE_ADMIN` | 同一測試專案的伺服器端服務帳戶 JSON |
| `VITE_JG83_PREVIEW_TEACHER_UID`、`JG83_PREVIEW_TEACHER_UID` | 同一教師測試帳號的 UID |

Vercel 的 `VERCEL_ENV` 用於辨識 Preview。兩個班級的正式 Firebase 專案皆禁止作為 83 屆 Preview 的目標。測試用服務帳戶只設定在伺服器端，保留 Preview 已可運作的 Node 設定。

使用尚未結算的測試日期，在訪客模式點選一格，觀察儲存圖示、狀態變更和重整後結果，並確認錢幣餘額維持原值。再用教師測試帳號結算另一個測試日期，核對符合條件的學生增加 2 銀幣。已結算日期補交增加 10 銅幣，學期首次清空再增加 3 金幣。重複補交需核對既有領取紀錄。

瀏覽器網路檢查器中的 `/api/correction-status` 回應標頭 `Server-Timing` 分別列出伺服器初始化、Firebase 驗證與 Firestore 交易耗時。Preview 的瀏覽器主控台另外列出取得權杖、HTTP 請求往返、點擊後顯示儲存圖示，以及點擊後顯示確認狀態的時間。409 的 `conflicts` 會列出 `submissionStatus`、`isSettled` 或兩者。

本機交易測試可在 Firestore 模擬器啟動後執行。測試使用獨立的 `demo-` 專案名稱。

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --test tests/correction-status.emulator.mjs
```

83 屆訪客在未結算日期可使用前端 Firestore SDK 直接更新訂正格。將 `firestore.jg83-preview.rules` 發布到獨立測試專案，以限制一次只能更新一格並核對日結算。83 屆正式專案只加入其中的單格更新規則，保留既有的教師、打卡及讀取規則。部署順序為先發布正式 Firestore 規則，再部署網頁。

模擬器須載入該規則，並同時啟動 Firestore 與 Authentication，才能執行下列測試。

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node --test tests/direct-correction.emulator.mjs
```

## 六甲知識銀行錢幣串接

六甲與五甲共用程式庫。六甲銀行功能透過 `VITE_JG82_BANK_ENABLED=1` 接上同網域的伺服器，雙熊版和拼圖版沿用同一份存簿。局部部署可使用 `VITE_JG82_BANK_SETUP=1` 先讓六甲教師設定學生 PIN。請在限制既有訪客直接寫入後才啟用正式兌換。

- 六甲正式伺服器使用 `JG82_BANK_ENABLED`、`JG82_BANK_TEACHER_UID`、`JG82_BANK_PIN_PEPPER` 和 `JG82_FIREBASE_ADMIN`。Firebase Admin 憑證必須屬於 `class-5a-app`，僅設定在伺服器。憑證與 PIN pepper 均不得放進 Git。
- 正式啟用時使用 `JG82_BANK_WALLET_CUTOVER=1` 和 `VITE_JG82_BANK_ENABLED=1`。發布規則前先確認正式教師的 UID、完成全班正式 PIN 設定，並保留正式部署和規則的回復版本。
- `firestore.jg82-emulator.rules` 只含隔離驗證用教師 UID。正式切換應以當下已發布的規則合併六甲改動，保留其他班級工具的規則。
- 回復時先停用金銀幣入帳，再依序協調前端版本和規則。已成立的扣幣及存簿交易須保留，不以舊帳務快照覆蓋。
- PIN 與錢幣驗證可用 `demo-jg82-bank` 在本機 Firestore 8089 與 Authentication 9099 執行 `tests/jg82-bank.emulator.mjs`。前端獨立測試使用 `VITE_JG82_EMULATORS=1` 和同一個 demo 專案設定。
