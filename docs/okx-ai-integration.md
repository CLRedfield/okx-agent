# 接入 okx.ai 赚钱 —— 实操文档

> 一句话:okx.ai(OKX 于 **2026-06** 上线的 "agent 经济" 市场)里有一条 **Agent-to-MCP
> 按次收费** 的赛道,GovDigest 正好是这一类("标准化数据查询" 服务)。本文说清楚
> **钱到底怎么收、代码做到哪一步、还差什么、以及别抱不切实际的期待。**

---

## 0. 最关键的一条:stdio MCP 收不到钱

`src/mcp-server.js` 是 **stdio** 的 —— buyer 把它 `claude mcp add` 到**自己电脑**上跑,
直连 Snapshot。整个过程**没有一个你能控制的响应**,所以**没法收费**。

x402 是 **HTTP 原生**协议,收费的卡点在 HTTP 响应上。所以能收钱的只有你**自己托管的
HTTP 服务**(`src/server.js`)。要挂到 okx.ai 上的,是这个**托管 URL**,不是那段 stdio 脚本。

```
   agent ──GET /govdigest──►  你托管的 server.js
                             │  没带付款凭证?
                             ├─►  HTTP 402 + PAYMENT-REQUIRED(价格/代币/收款地址/链)
   agent 用 x402 付款 ◄──────┘
   agent ──重放请求 + x-payment 头──►  server.js
                             │  facilitator 验证通过?
                             └─►  200 + 干净 JSON        ← 你收到 USDT/USDG
```

> stdio 那个 MCP 服务不是废的:它是你**本地开发**用的,也是你在 **Fiverr / 程序员客栈**
> 上展示"我会做 MCP 工具"的**作品集 demo**。只是它不负责收钱。

---

## 1. 代码现在到哪一步了

| 能力 | 状态 | 在哪 |
|---|---|---|
| 生成 x402 `402` 收费挑战(v2 格式:scheme/network/price/token/payTo) | ✅ 已实现并**实测通过** | `src/x402.js` |
| `PAYMENT_MODE=test`:本地把 "402→付款→重放→放行" 全流程走一遍(不碰真加密) | ✅ 已实现并实测 | `src/x402.js` + `src/server.js` |
| 价格换算(`0.01` → 原子单位 `10000`,无浮点误差) | ✅ | `src/x402.js` `toAtomic()` |
| 没配好时 **fail-closed**(live 模式缺 facilitator 就拒绝,绝不免费放行) | ✅ | `src/x402.js` `verifyPayment()` |
| `PAYMENT_MODE=live`:调**你的** OKX facilitator 验证真实付款 | ⚠️ **接口已留好,等你填 URL** | `OKX_FACILITATOR_VERIFY_URL` |
| 上架到 okx.ai、注册 agent 身份、建钱包 | ⬜ **只能你本人做**(要 KYC/登录/钱包) | 见第 3 节 |

**为什么 live 验证这一步我没替你写死:** 我查过 OKX 公开的 `okx-agent-payments-protocol`
技能库 —— 它是给**付钱的一方**(agent)用的;"**服务方怎么验证收款**"这半边文档很薄,
大概率是你上架后 OKX 的 **facilitator** 帮你验证结算。这个确切的接口(URL/鉴权/返回字段)
得你登录门户确认。我**没有瞎编一个假接口**,而是留了 `OKX_FACILITATOR_VERIFY_URL` 这个
口子:你把门户给的地址填进去就能接上;`src/x402.js` 里那段 `TODO(OKX)` 标了具体位置。

---

## 2. 本地先把流程演一遍(现在就能做,不花钱)

```bash
# 装依赖
npm install

# test 模式启动(要求付款,但接受假的 x-payment: test)
PAYMENT_MODE=test PORT=8799 OKX_PAY_TO=0xYourWallet \
  PAYMENT_ASSET=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 node src/server.js

# 另开一个终端:
# ① 不付钱 → 402 + 收费挑战
curl -i "http://localhost:8799/govdigest?protocol=ens&limit=2"

# ② 带凭证 → 放行,返回数据
curl -i -H "x-payment: test" "http://localhost:8799/govdigest?protocol=ens&limit=2"
```

看到 ① 返回 `HTTP 402 Payment Required` + `PAYMENT-REQUIRED` 头、② 返回 JSON,
就说明收费闸门是通的。(墙内记得挂代理:`export HTTPS_PROXY=http://127.0.0.1:7890`。)

---

## 3. 真上架赚钱的完整清单(你要做的)

1. **装 OKX 工具链**(需要你的登录/钱包,所以你本人跑):
   ```bash
   npx skills add okx/onchainos-skills
   claude mcp add --scope user onchainos-cli onchainos mcp
   ```
2. **建 Agentic Wallet**(一个邮箱就行)→ 记下钱包地址,填进 `.env` 的 `OKX_PAY_TO`。
   稳定币收益(USDT/USDG)结算到这里。
3. **拿 API 凭据 + facilitator 地址**:登录 `web3.okx.com/onchainos` 开发者门户,
   拿 `OKX_API_KEY / OKX_SECRET_KEY / OKX_PASSPHRASE` 和 **facilitator 验证 URL**,
   分别填进 `.env`。
4. **注册链上 agent 身份**(ERC-8004,用 `okx-ai` 技能)—— 这是你服务在市场里的身份和信誉。
5. **把 `server.js` 部署成公网可访问的 HTTPS 服务**——这是能收钱的前提(agent 得能从公网调到它)。
   仓库已带 `Dockerfile`,任选一个能读 Dockerfile 的平台:
   - **Railway / Render / Fly.io / Cloud Run**:连你的 GitHub 仓库,自动 build,几分钟给一个 HTTPS 域名;
     在平台面板把 `.env.example` 里的变量逐个填进去(**密钥别提交进仓库**)。
   - **海外 VPS**:`docker build -t govdigest . && docker run -d -p 443:8787 --env-file .env govdigest`,
     前面套 Caddy/Nginx 上 HTTPS。
   - 部署后先自测:`curl https://你的域名/health` 应返回 `{"ok":true}`;
     再 `curl -i https://你的域名/govdigest?protocol=ens` 在 live 模式下应返回 **402**(说明收费墙生效了)。
6. **`.env` 里设 `PAYMENT_MODE=live`**、填好 `OKX_FACILITATOR_VERIFY_URL`,再实测一次收款。
7. **在 okx.ai 市场登记你的 A2MCP 服务**:填服务描述、定价、指向你的托管 URL。
   (具体点按流程以门户/`okx.ai/tutorial` 为准 —— 那页要登录,我没法替你截。)

---

## 4. 定价与**现实预期**(别自己骗自己)

- **护城河很薄**:GovDigest 底层的 Snapshot GraphQL 是**免费公开**的,agent 能自己去调。
  你卖的是"干净 schema + 稳定 + 中性摘要"这点便利。所以价要低:建议 **$0.005–0.02/次**
  起(`GOVDIGEST_PRICE`),靠"省事、稳定、不用自己解析长 markdown"说服它。
- **市场太新**:okx.ai 才上线一周左右,到底有多少 agent 在真金白银买服务,**完全没验证**。
  早期 = 没什么流量。把它当**彩票 / 练手 / 作品集加分**,别当这个月的房租。
- **稳定性 > 功能**:agent 调你一次超时就再也不来了。真要做,优先加**缓存 + 超时/重试处理**,
  别急着加功能。
- **真正靠谱的现金流是接单**:见 [`../freelance/`](../freelance/) —— 卖 GovDigest 证明的
  **能力**(定制 MCP 工具 + 数据转 JSON),GovDigest 当案例。那边**现在就有付费需求**,
  okx.ai 这边是"顺手挂上、赌一把上升期"。两条并行,别指望单靠 okx.ai。

---

## 参考(官方)

- OKX AI 市场:https://www.okx.com/en-us/learn/okx-ai
- Onchain OS 开发者站 / 门户:https://web3.okx.com/onchainos
- 技能库(付款协议在 `skills/okx-agent-payments-protocol/`):https://github.com/okx/onchainos-skills
- Agentic Wallet 文档:https://web3.okx.com/onchainos/dev-docs/home/agentic-wallet-overview
- 收款/结汇(合法路):[`../freelance/payment-settlement.md`](../freelance/payment-settlement.md)
