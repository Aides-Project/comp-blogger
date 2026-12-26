# Blogger connection checklist

For the writer's steps, see [Getting started](README.md#getting-started) or [开始使用](README.zh-Hans.md#getting-started). The package contains no Google registration or credentials. Live access stays unavailable until the publisher and the host have reviewed a real registration.

## Registration and consent

1. The publisher enables Blogger API v3 in a dedicated project. [Personal mode](https://support.google.com/cloud/answer/15544987?hl=en) is limited to its creator and exempt from Google's OAuth verification. It cannot be converted to External. Use another project with authorized testers for multi-user testing. Check actual scopes, domain ownership, privacy disclosures and [verification requirements](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) before public use. Verify the publisher, region, quotas, costs and any organizational restrictions independently.
2. Register a [desktop client](https://developers.google.com/identity/protocols/oauth2/native-app) for the intended environment. Verify the host's trusted registration, repository ID, review revision, declared actions, public client flow, offline refresh and revocation. Only the initiating device opens the browser and receives the one-time loopback callback at `http://127.0.0.1:{port}/oauth/blogger` with PKCE. The host checks the issuer and OpenID subject. Never include a shared secret, authorization code, callback payload or refresh token in the component.
3. Confirm the service origin `https://www.googleapis.com`, the dedicated `blogger` profile, connection and connector, and a separate human-only account. Authorize `openid` and `https://www.googleapis.com/auth/blogger.readonly` first. Offer `https://www.googleapis.com/auth/blogger` only for a needed change. Keep other Google products independent. Recheck scope reduction, changed identity, previous opt-outs and resource restrictions on every reconnect.
4. The host [lists the current user's blogs](https://developers.google.com/blogger/docs/3.0/reference/blogs/listByUser) without requesting post content. Compare ID and domain and bind only the selected IDs in this Area. Confirm the account's role again before accessing posts. Keep data and derivatives within native display in accordance with the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy). No permission is given for a model, persistence, indexing, embedding, automation, forwarding or export.

| Action | Scope | Target and receipt |
| --- | --- | --- |
| blogs | Read | Names, blog IDs and domains |
| posts, detail | Read | [List](https://developers.google.com/blogger/docs/3.0/reference/posts/list) by state, label and page, then request a single post by ID |
| queue | Read | The View refreshes counts. The widget reads only the same device’s current result for up to five minutes. At most 200 drafts and 200 scheduled posts. Retain lower-bound status |
| compare | Read | Compare the entered draft with a fresh blog and optional post. No Google write |
| create | Read and write | [Insert](https://developers.google.com/blogger/docs/3.0/reference/posts/insert) with `isDraft=true` and check a new draft ID |
| edit | Read and write | [Patch](https://developers.google.com/blogger/docs/3.0/reference/posts/patch) with `publish=false` and verify the same draft |
| publish, schedule | Read and write | [Publish](https://developers.google.com/blogger/docs/3.0/reference/posts/publish) with an empty body. Use `publishDate` for scheduling. Check status and scheduled instant |

## Authorized test plan

- Use only a separately approved test blog with synthetic posts. Test two blogs with the same name, unrelated Google connections, readers, authors and administrators. Check empty results, page 10, a repeated cursor, role reduction, denial, disconnection, late replies and rate limits.
- Confirm that only your own plain-text draft can be edited. Check lossless handling of line breaks and markup-like text. A rich or scripted remote post must stay inert. Compare both versions after another editor changes the post. Reject a different author, domain or ID and preserve independent user notes.
- Check the one-use, five-minute preview. Approval must show the exact text and effect. Decline, refresh the preview and verify no earlier operation was sent. Test cancellation and expiry on both clients. A strong ETag, if available, is sent with the write. Verify actual conditional request behavior separately.
- Compare a saved draft again before publication. Verify the audience in Blogger. The [v3 resource definitions](https://www.googleapis.com/discovery/v1/apis/blogger/v3/rest) do not provide a complete reader list. Require explicit acceptance that anyone may read. A private-only request cannot proceed. Reject a nonexistent local time or mismatched offset. Exercise both offsets of a repeated hour. Verify `SCHEDULED` and the exact instant independently of a `LIVE` result.
- Interrupt creation after submission. Preserve the unknown outcome, compare the service list and verify a single post before considering another attempt. Check local disconnect, Google revocation and removal separately. Confirm both devices stop displaying restricted results. Remove synthetic remote content through Blogger only with separate authorization.

## 连接与验收要点

个人模式仅限项目创建者，无法转换为外部应用。多人测试另建获准的外部测试项目。发行方需核对项目主体、地区、配额、费用、隐私披露、组织限制和实际权限审核。启用 Blogger API v3，登记独立桌面客户端。由发起设备通过系统浏览器、PKCE 和一次性回环回调登录，宿主核对 OpenID 主体、环境、仓库与授权范围。未完成宿主审核时保持关闭。

先授予只读权限并列出博客。按数字 ID 和域名消歧，逐项授权所选领域的资源。需要保存或发布时再授予管理权限。在原生文章页面手动刷新数量。小组件只能在本机展示五分钟内仍获授权的结果，部分统计标为下限。内容及衍生数据仅限原生展示。断开、撤权、重连和卸载后检查两端，确认旧结果不可复用。

在获准隔离博客用合成数据逐项核对上表，覆盖作者降权、分页异常、脚本、并发、撤销、审批过期和夏令时。仅允许无损修改自己的纯文本草稿。每次操作需新预览和单独审批。核对读者设置，无法接受公开阅读时停止发布。创建后丢失回执时，先检查远端实际文章数，禁止自动重发。定时发布必须回读精确时间与状态。
