# Gaulois Aerion Direct Messaging

## Feature scope

This release adds private one-to-one conversations between parents and academy staff.

- Parents can start conversations with administrators and coaches assigned to their linked players.
- Coaches can start conversations with administrators and parents linked to their assigned teams.
- Administrators can start conversations with active parents and coaches.
- Administrators can review academy-wide conversation history.
- Only the two conversation participants can send replies. An administrator viewing a conversation they do not participate in has read-only access.
- The inbox shows unread counts, and unread direct messages are included in the existing notification bell.
- Supabase Realtime refreshes active inboxes and notification counts.

## Database

Migration: `supabase/migrations/20261229000200_gaulois_direct_messaging.sql`

It creates:

- `ga_conversations`
- `ga_conversation_members`
- `ga_messages`

It also creates scoped RPCs for the eligible contact directory, starting conversations, inbox summaries, message history, read state and sending messages.

The migration is additive. It does not alter parent registration, player links, coach assignments, payments, attendance or existing notifications.

## Apply and run

From the repository root:

```bash
git status
git fetch origin
git checkout feature/direct-messaging
git pull origin feature/direct-messaging
npm install
npm run build
```

After reviewing the feature and confirming the intended Supabase project:

```bash
supabase link --project-ref fjgoxseimloawwjorxmb
supabase db push
npm run dev -- --host 0.0.0.0
```

The database push applies the additive migration to the linked Supabase project. Confirm the linked project before running it.

## Role-based acceptance tests

1. Parent account:
   - Messages shortcut appears.
   - New message directory contains academy admins and coaches assigned to the parent's linked player(s).
   - Parent can start a conversation with an assigned coach or admin.
   - Parent cannot access another parent's conversation or message a coach assigned only to another team.
2. Coach account:
   - Messages shortcut appears.
   - Directory contains admins and parents linked to players in the coach's assigned teams.
   - Coach cannot start a conversation with a parent outside assigned teams.
3. Admin account:
   - Messages shortcut appears.
   - Inbox displays academy-wide conversation history.
   - Admin can open and read conversations without being a participant.
   - Admin cannot reply inside a conversation unless they are one of its two participants.
   - Admin can start a separate direct conversation with a parent or coach.
4. Messaging behaviour:
   - Messages arrive in real time while the recipient is signed in.
   - Unread counts appear in the inbox and existing notification bell.
   - Opening a conversation marks that user's messages as read.
   - Logging out removes the realtime subscription.

## Current limitations

- Text messages only; attachments, group conversations, message editing/deletion and push notifications are not included.
- Realtime updates are delivered while the user has the portal open. The existing notification bell reflects unread messages when the portal session is active.
- Admin audit access is read-only for conversations where the admin is not a participant. This preserves the two-person private conversation model.
