## Inspiration

We wanted to make it easier for Toronto creators to meet someone they could learn from. A personal introduction gives you a reason to reach out, and a coffee gives you time to compare notes. We built Stan Connect to make those introductions easier to arrange.

## What it does

Stan Connect helps Toronto creators discover people who are inspired by the same creators. New members connect their Instagram accounts, describe what they make, and name up to three inspirations for their videos. Stanley uses those answers to place them in a creator group. Members start with two invitations to bring people they know into that group.

Members can opt in for weekly introductions based on shared contacts, an invitation path, or compatible interests and availability. Both creators decide whether to connect and approve the same café and time.

We also built a creator-research demo with Stanley. It asks Stanley to look at a creator’s latest public videos, recommend three people to study, and point out a technique to try from each.

## How we built it

We built the app with Expo and TypeScript, backed by a Bun API and Supabase. Postgres handles invitations, weekly matching, and meeting approvals so both creators see the same plan.

We turned Stanley’s messaging interface into an HTTP API at `stanleyapi.leonsilicon.com`. A backend sends a prompt to a Cloudflare Worker, which delivers it to Stanley through our existing Jaws and Beeper connection. Telegram is the first choice, with WhatsApp as a fallback. A Durable Object tracks the request ID, matches Stanley’s reply, and makes the answer available as JSON. The demo uses our own authorized Stanley chats, and Beeper credentials stay in Jaws.

## Challenges we ran into

Chat replies are asynchronous and can arrive between other messages. We match replies using a unique reference or a quote of the outgoing message. The Worker reuses the original request on retries and checks the original chat if delivery is uncertain. That prevents a retry from sending the same prompt over both channels.

Matching creators also meant keeping track of who actually knew whom and when both people were free. We built those checks into the matching flow and made changes to the meeting plan require a fresh approval from both people.

## Accomplishments that we're proud of

We built the flow from a personal invite to an agreed coffee meeting. We also verified two live conversations with Stanley. On WhatsApp, it asked for a handle or video links to identify the creator’s work. When we tested the hosted API over Telegram, Stanley suggested two creators to study and broke down a technique from each.

## What we learned

Creator recommendations depend on giving Stanley a concrete starting point, such as a profile link or a few recent videos. For introductions, the recorded connection and the shared time slot are what let people act on a recommendation.

## What's next for Stan Connect

We want to run several weekly rounds with a small Toronto cohort and learn which introductions lead to useful conversations. We also want to let creators supply specific videos in the app so Stanley’s suggestions can refer to work they choose to share.
