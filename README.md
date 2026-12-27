# Blogger for Aides

[简体中文](README.zh-Hans.md)

## Overview

Turn your own note into a blog draft in Chat without signing in to Blogger. A model authorized to process the selected text must be available.

**Blogger access is unavailable pending Google registration and review.** The native editor, live widget counts, reading, comparison, saving, publishing and scheduling are unavailable. The following service instructions apply only after approval.

## Features

**Draft a blog post from my note** returns a title, plain-text body and optional labels. It never reads from Blogger or saves or publishes the result.

In **Edit widgets**, preview the Blogger widget in three sizes. Small shows a sample draft count. Medium and large also show scheduled posts and the time of the check. The preview uses fictional figures and never connects to Google.

### Service features pending approval

- Choose a blog by ID and domain. Browse drafts, scheduled posts or published posts by label. Request the body only when you need it. For a published post with a verified Blogspot link, confirm the destination before opening it.
- Preview plain text, compare both versions and save a new draft or revise one of your own. The editor escapes HTML and preserves line breaks. Rich HTML that cannot be saved without changes is read-only and appears as inert source.
- Check one blog's draft and scheduled counts in the read-only widget. A partial count is a lower bound. Drafts include work that has no pending approval. Check the timestamp and reopen Blogger for a fresh reading.

## Getting started

1. Enable **Draft a blog post from my note** in your Area. Open a new Chat and manually select the Skill.
2. Add a local passage you wrote and may share with the selected model. Ask for a draft and review the reply. Keep a separate copy if needed.

### Setup only after approval

1. Enable Blogger in the intended Area. In Accounts, connect Blogger through the system browser. Check the Google account, choose read access and enable only the blog list first. Other Google connections stay separate.
2. Open **Blogger posts** and choose **List my blogs**. Match both the numeric ID and domain, even when titles are identical. Return to the connection settings and allow one blog ID per line, such as `123456789`. Enable the reads you need for this Area and allow native display.
3. Select the authorized blog or enter its numeric ID. Choose **Drafts**, **Scheduled** or **Published**. Readers should choose **Published**. Enter an optional label, select page 1 and choose **Load posts**. Start over at page 1 when you change filters. Choose a post ID and select **Open post** to read the text. Each page holds up to 20 posts. Narrow the label if page 10 shows partial results.
4. To use the widget, allow queue access and choose one authorized blog ID. On the same device, open **Blogger posts**, select that blog and choose **Check draft and scheduled counts**. The widget displays that local result for up to five minutes or until access expires, whichever comes first. Repeat the check to refresh, then reload the widget in this Area. Each state covers up to 200 posts. Missing data cannot establish a zero count. The widget never polls Google.
5. To save or publish, add Blogger management access and enable each required action separately. Keep an independent copy of your own writing before closing the editor or changing accounts.

## Examples

Ask “Turn my selected note into a blog post.” Use only your own material that you may share with the selected model. The Skill returns a title, plain-text body and optional labels in Chat. It does not save or publish the draft. Keep Blogger results out of Chat.

### Examples only after approval

- **Create.** In the desktop composer, start a new draft titled `A quieter route`, add a paragraph and labels `Walks, Maps`. Compare the text with the target blog, check the author, ID and domain and approve saving a remote draft. Other blog editors may see it. Verify the returned post ID and `DRAFT`.
- **Revise.** Load the saved draft by ID. Edit your text and compare it with the remote copy. Check the timestamp and both versions before approving a replacement. On conflict, keep your text and reload the remote version before deciding what to keep. Use Blogger directly if the post is read-only.
- **Publish or schedule.** Compare the unchanged saved draft again. Check reader settings in Blogger. Aides cannot verify a complete reader list. Continue only if anyone may read the post. Confirm the author, destination, audience, time zone and time in a separate approval. For example, `2030-10-27T10:00:00-04:00` in `America/New_York` means 14:00 UTC. Choose a future time at least two minutes away and include the numeric offset. Check `SCHEDULED` and the returned time. Only `LIVE` confirms publication.

A preview expires after five minutes or a host restart. Repeat it after edits or cancellation. If a write times out or the receipt is missing, check the list and post details in Blogger. Do not send it again while the outcome is unknown.

## Requirements

Use Aides 0.8.6 or later with presentation v4, the native Blogger composer and matching `widgetPresentation:1`, `service:1`, `ecosystemServices:2` and `serviceGroups:1` on client and host. Upgrade incompatible devices first. Live use needs network access, a reviewed desktop OAuth client, Blogger API v3 and a Google account with access to the selected blog. The component makes no purchases. Check the project's quotas and any hosting or domain costs separately.

Use a title of up to 150 UTF-8 bytes, a plain-text body of up to 8,192 bytes and up to 20 unique comma-separated labels totaling at most 200 bytes. If sign-in is unavailable, check registration with the workspace administrator. If rate limited, wait before refreshing. If disconnected, reconnect the same account and recheck the blog ID.

## Permissions

The writing Skill needs only the text you provide and permission to use the selected model. No Google connection is required.

### Separate permissions after approval

The host verifies identity with OpenID and reads Blogger with `blogger.readonly`. Saving drafts and publishing also need `blogger`. Google receives the authorized queries and approved changes. Comparison sends your input to the workspace host and reads Blogger without saving your new text there. Each write requires a new approval. A remote change is still possible between the final check and the write.

Blogger results are restricted to native display. They cannot be used for local or cloud models, long-term storage, indexing, embeddings, forwarding or background automation. Disable actions or remove the Area binding, disconnect the account and revoke the grant in Google to end access. Removing this component leaves your own notes and remote posts intact. Manage scheduled posts in Blogger even after removal. Recheck account, blog IDs and disabled actions after reinstalling or upgrading.

## Development

This unreleased source requires a matching local CLI and SDK that support the connectors directory and widgetPresentation v1. The [pinned workflow tools](https://github.com/Aides-Project/components/tree/62a415fbe88026cf3556d43ffaf778fe7aac7020) still target the previous package format.

Use Node.js 24.12 or later. Set AIDES_COMPONENT_CLI to the absolute path of cli/index.mts in the compatible local checkout. Use the CLI and SDK from that same revision. Verify the dedicated Blogger profile even though it shares a Google API origin with Drive. Before installation, check that `inspect` lists widgetPresentation v1, service v1, ecosystemServices v2 and serviceGroups v1 under hostRequirements.

~~~sh
node "$AIDES_COMPONENT_CLI" inspect
node "$AIDES_COMPONENT_CLI" validate
node "$AIDES_COMPONENT_CLI" locales
node "$AIDES_COMPONENT_CLI" test component test/fixtures/contracts.json
node --test test/*.test.mjs
node "$AIDES_COMPONENT_CLI" publication check
node "$AIDES_COMPONENT_CLI" publication check --version 1.0.0
node "$AIDES_COMPONENT_CLI" package component dist
node "$AIDES_COMPONENT_CLI" verify dist/blogger-1.0.0.zip dist/blogger-1.0.0.zip.sha256
~~~

Set AIDES_DEBUG_SERVER to the absolute path of the matching debug executable. Run the following isolated tests without Google credentials. See the [connection checklist](CONNECTION.md) before authorized service testing.

~~~sh
node "$AIDES_COMPONENT_CLI" inspect dist/blogger-1.0.0.zip
node test/isolated.mjs dist/blogger-1.0.0.zip
node "$(dirname "$AIDES_COMPONENT_CLI")/isolated.mts" dist/blogger-1.0.0.zip
~~~

## Contributing

Read the [contribution guide](CONTRIBUTING.md). Use synthetic data and update both languages, the tests and the [changelog](CHANGELOG.md).

## License

[MIT](LICENSE)
