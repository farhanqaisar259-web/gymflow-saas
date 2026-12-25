# Staff messaging

Open **Messages** in the sidebar, then **New chat**. Search the contact directory by
name, email, or role, choose one colleague for a direct conversation or up to 19
for a group, enter a conversation name and first message, and start the conversation.
Select a chat to reply. Search above the chat list filters your conversations.

Contacts are active user accounts with active membership in the current organization.
They are not phone contacts. An employee/person record alone does not create a chat
contact: an authorized account administrator must provision that person's login and
organization membership. Gym customers and employees without login accounts do not
appear. Switch the organization selector to use another organization's contact list;
conversations are never shared between organizations.

| User/access | Messaging access |
| --- | --- |
| Administrator/boss | Find active colleagues, create chats, and participate in invited chats |
| Manager | Same messaging access |
| Admission/reception staff | Same messaging access |
| Other active staff | Same messaging access |
| Nonparticipant, including administrator | Cannot read or send in that conversation |
| Inactive account/membership, other organization, or logged out | No access |

Messaging currently uses active organization membership rather than separate role
permission flags. Employee/account administration permissions do not grant access to
other people's private chats. Existing employee permissions still control HR operations;
this module does not change them.

The inbox and selected conversation refresh every three seconds while the page is visible.
This is polling, not WebSocket delivery. Drafts survive refreshes; scrolling stays where you
are when reading older messages. Near the bottom, new messages scroll into view. Polling
retries after connection failures and stops when leaving the page. Opening a conversation
marks it read for you. Unread counts are not per-message delivery/read receipts.

Features include responsive desktop/mobile layouts, contact and conversation search,
direct/group text conversations, sender names, timestamps, unread counts, and audit
events for chat creation and sending. Messages are limited to 4,000 characters; the
latest 500 messages and 100 most recent threads are displayed. Older data remains stored.
There are no attachments, calls, typing/online indicators, push notifications,
message editing/deletion, participant management, or WhatsApp integration.

Deployment requires migrations through 018. Use the supported server migration runner
after authorizing the target database change. A DATABASE_MIGRATION_REQUIRED response
does not repair the schema by itself.

Verification: build the client, then run
`node scripts/verify-messages-browser.mjs` from `client`. This uses isolated hidden Chrome,
the production client bundle, and fixture authentication/API responses. It tests live
arrival without navigation, draft preservation, sending, contacts, and mobile layout.
Run `npm run test:isolated -- test/staff-messaging.integration.test.js` from `server`
for real SQL integration and authentication/CSRF checks on a disposable database.
