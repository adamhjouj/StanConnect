# HackAI-Toronto
hackai toronto proj

orca://pair?code=eyJ2IjoyLCJlbmRwb2ludCI6IndzOi8vMTAwLjY2LjczLjA6Njc2OCIsImRldmljZVRva2VuIjoiNGI4OTJmMTE4NWY0M2FkYjk4ZWU0ZTMzYTNlZTEwOWQwMmUwNjRhMjFlMGM5MWNmIiwicHVibGljS2V5QjY0IjoibTlwWnZkeFJmc0hScHhOTERHZEx3S3dDSWJ6TlJqWGFPenk5cmI2VkhVaz0iLCJwYWlyZWREZXZpY2VJZCI6IjZjOTE2MDZiLTE0ODMtNGI5ZC05OWRmLWI4NWJkNTc1ZGM4ZCIsInNjb3BlIjoicnVudGltZSIsImhvc3REZXNjcmlwdG9yIjp7Imluc3RhbGxhdGlvbklkIjoiZTFmNTg0MzUtZTI2MC00MTFkLWFhZjMtMWRmZjgwYjY5MmY3IiwibWFjaGluZUJpbmRpbmciOiI1dEcyMllNQVZITnlhbTRDR1VaLW92b1JtbTExZFY1M1RBbFRLNFFRWVFvIn19

http://100.66.73.0:6768/web-index.html#pairing=orca%3A%2F%2Fpair%3Fcode%3DeyJ2IjoyLCJlbmRwb2ludCI6IndzOi8vMTAwLjY2LjczLjA6Njc2OCIsImRldmljZVRva2VuIjoiNGI4OTJmMTE4NWY0M2FkYjk4ZWU0ZTMzYTNlZTEwOWQwMmUwNjRhMjFlMGM5MWNmIiwicHVibGljS2V5QjY0IjoibTlwWnZkeFJmc0hScHhOTERHZEx3S3dDSWJ6TlJqWGFPenk5cmI2VkhVaz0iLCJwYWlyZWREZXZpY2VJZCI6IjZjOTE2MDZiLTE0ODMtNGI5ZC05OWRmLWI4NWJkNTc1ZGM4ZCIsInNjb3BlIjoicnVudGltZSIsImhvc3REZXNjcmlwdG9yIjp7Imluc3RhbGxhdGlvbklkIjoiZTFmNTg0MzUtZTI2MC00MTFkLWFhZjMtMWRmZjgwYjY5MmY3IiwibWFjaGluZUJpbmRpbmciOiI1dEcyMllNQVZITnlhbTRDR1VaLW92b1JtbTExZFY1M1RBbFRLNFFRWVFvIn19

Thanks, that’s clear. I'm digging in.

My verdict: promising creator discovery, a strong demo opportunity, and a risky interpretation of the theme. I would test this version before committing to another full architecture.
Question	Honest assessment
Would people use it?	Possibly. Seeing someone’s work plus knowing they want to meet creators is a meaningful discovery experience. Repeat use remains unproven.
Is it distinctive?	The useful combination is creative taste, actual work, and mutual intent. Swiping itself contributes little differentiation.
Does it fit the theme?	Shared inspiration is a creative interpretation, but following someone doesn’t establish that you know them. Turning creator references into topic clusters weakens the person-mediated connection further.
Is it demoable?	Yes. Two real users discovering each other’s work, expressing mutual interest, and confirming coffee makes a clear live story.
Keep these ideas:
- Ask what someone wants to create, rather than importing everyone they follow.
- Let actual work drive discovery.
- Require mutual interest before opening a conversation.
- Support both inspiration and relationships, with collaboration optional.
Change these mechanics:
1. Ask for one to three references and what they admire. Separate topic, format, tone, and production style. Let people describe an aspiration without having existing work.
2. Separate appreciation from permission to contact. “Like” or “Save” means appreciation. Connect means willingness to talk. Coffee means interest in meeting. Don’t require a like before coffee.
3. Match people, not individual posts. A creator’s clips help someone decide whether to connect; liking multiple clips shouldn’t generate multiple relationships.
4. Make discovery finite. Show a small batch of relevant creators, then offer a useful next step. Calling an endless video feed “inspiration” won’t prevent passive scrolling.
5. Describe contact restrictions accurately. Unlock in-app messaging after mutual connection. Hiding social links doesn’t create anonymity—videos can contain faces, handles, and watermarks.
6. Keep coffee as a proposal. Mutual coffee interest opens planning; both still choose and confirm a time and venue.
7. Preserve a real introduction path for the demo. For example, Leon personally invites creators he knows into a circle; their work then drives mutual discovery. Show accurate invitation context alongside creative compatibility.
The official rubric gives 35% to working live and 30% to theme fit. Get an organizer’s interpretation of the shared-inspiration approach before relying on it for the main prize. Official rules

Smallest useful prototype

Choose creative references → confirm a suggested creative circle → browse five relevant creators’ clips → mutual Connect → private conversation → mutual Coffee → both confirm a plan.

Seed it with roughly ten consenting creators and one representative clip each. Use supplied clips and preferences initially; connected social accounts can come later.

Measure reciprocal conversations and confirmed meetings. Likes and watch time won’t establish that this solves creator isolation.

The implementation handoff currently describes the previous curated-introduction version. It needs revision if you choose this feed-and-mutual-interest model.

Worked for 1m 49s
The strongest insight is discovering people through work you genuinely relate to, in a place where both people want creator connections. The biggest product risk is becoming another passive video feed; the biggest judging risk is treating shared fandom as an existing relationship.

I would test a finite feed with explicit mutual connection and optional coffee. For the demo, preserve a genuine invitation path through Leon or Parth. The impressive moment is two people seeing why they connect and choosing to meet—not the swipe animation.

The implementation handoff still specifies the previous version, so this concept needs a decision before it becomes the build target.

how else might you interpret "through who you know" as creators?
For creators, “know” can mean knowing someone’s work, trusting their taste, sharing a history, or having access to their community. Each interpretation suggests a different product.
Interpretation	What “through” means	Example
People whose judgment you trust	Their recommendation helps you discover someone worth meeting	Leon recommends three emerging creators and explains what he appreciates about their work
People who already engage with your work	Existing supporters introduce you to their networks	A regular viewer introduces you to a filmmaker they know
People you’ve created with	A past collaboration opens another relationship	Your editor introduces you to another creator whose approach complements yours
People who shaped your creative style	Inspiration creates a visible connection between creators	Someone discovers your interpretation of a format through its original creator
People who host spaces you belong to	A creator brings their community together intentionally	Parth invites participants into a creator session where they discover each other’s work
People who share a story with you	A guest, subject, teacher, or organizer connects different perspectives	Someone you interviewed introduces you to another person with a compelling related story
Three interpretations feel especially useful for your idea:

1. Through someone’s taste.
You know Leon’s judgment and enjoy what he makes. Leon highlights creators he finds interesting; you discover them through his recommendations. This gives the connecting creator an active role and gives beginners visibility. Your teammates can supply actual recommendations immediately.

2. Through someone’s creative influence.
This is closest to your current concept. A creator introduces a format; others make their own interpretations; people discover one another through that shared inspiration. Preserve the actual source and each person’s distinct contribution. The connection becomes more convincing when the original creator actively invites participation or showcases responses.

3. Through someone’s community.
You arrive because of Parth, then discover people you would otherwise never encounter. The feed shows their work, mutual interest opens conversation, and coffee is optional. Parth contributes the initial context and gathering point; participants build relationships independently afterward.

For your feed concept, I’d combine community and taste: participating creators host or curate a space, people enter through them, and actual work helps members choose whom to connect with. Shared inspiration improves discovery within that space.

One useful test for every interpretation is:
What does the connecting person contribute—trust, access, context, an invitation, or a shared creative activity?

If the answer is specific, you have a stronger explanation of “through.” If the person’s name can be replaced by a topic label without changing the experience, the mechanism is primarily interest matching.

Your boldest creator-specific interpretation is “reach people through the people whose taste you trust.” It preserves your inspiration idea while giving Leon and Parth a meaningful role beyond attracting signups.

explain that in more detail: reaching people thru people whose taste you trust
It means using a creator’s judgment as your route to people you haven’t met. You’ve seen enough of their work to think, “If they find someone interesting, I want to take a look.”

Think about someone who consistently recommends music you love. Their recommendation gives you a reason to try an unfamiliar artist. Here, the recommendation introduces you to another person—and the app helps you form a relationship.

There are two different signals here:
- “I want to make content like Leon.” That describes your creative aspirations.
- “I trust Leon to introduce me to interesting creators.” That describes whose judgment you trust.
Those signals can overlap, but they produce different experiences. Your current idea primarily captures the first. This interpretation adds the second.

Here’s a hypothetical version using your team.

Leon creates a circle around thoughtful tech storytelling. He personally selects a few creators whose work he appreciates, including people with small audiences, and explains what caught his attention.

You enter because you trust Leon’s judgment. You discover Maya’s video about learning to build her first app. You like her approach, watch another example, and express interest in connecting.

Maya also joined because she wants to meet creators. She sees your work and reciprocates. You can now talk, exchange ideas, or arrange coffee.

The path is:

Your trust in Leon → Leon’s actual recommendation → Maya’s work → mutual interest → a new relationship.

Leon supplies the starting context. You and Maya decide whether there’s a connection.

The recommendation needs to contain something useful.

A generic list of accounts is weak. Each recommended person should come with:
- A representative piece of work.
- A specific explanation of what the curator appreciates.
- What the person is interested in discussing or exploring.
- Their availability for creator connections.
For example, a curator might appreciate someone’s clear explanations, unusual perspective, thoughtful editing, or willingness to document mistakes. Those are much more informative than follower counts.

This could fit naturally into your video-feed concept.

The experience could work like this:
1. Choose a participating creator whose judgment you trust.
2. See their selected creators and the reasons behind those selections.
3. Browse those people’s actual work.
4. Express interest in connecting.
5. Open conversation when interest is mutual.
6. Suggest coffee when both people want to meet locally.
You could show different views: “Selected by Leon,” “Selected by Parth,” or “Recommended by people you’ve met.” Over time, ordinary members could recommend interesting people too, with each recommendation attributed accurately.

The critical boundary is who made the recommendation.

If Leon personally selects Maya, the app can say “Selected by Leon.”

If your AI finds Maya because her content resembles references associated with Leon, the accurate label is something like “Matches your interest in personal tech storytelling.” It cannot imply that Leon knows or endorses her.

That distinction determines whether the person is genuinely acting as a connector or serving as an inspiration reference.

Why would someone participate as a curator? They get to build a community around what they value, surface emerging talent, and discover people through recommendations flowing back from members. Your team can test whether that’s worthwhile without promising a scalable business around unpaid curation.

Keep the initial burden small: a handful of selections with short explanations. The app handles discovery, mutual interest, and planning afterward.

The central promise becomes:
Discover creators through people whose judgment you value. Get to know them through their work. Connect when the interest is mutual.

For the hackathon, active creator participation gives “through” a concrete mechanism. Whether familiarity with a creator counts as “knowing” them remains a creative interpretation of the theme—but the creator now contributes an actual introduction route rather than simply lending their name to an interest category.

i dont like the fact that it depends on the creator to actively use the app; i feel liek theres so much untapped potential in all the mutuals who follow and post content for the same creator because most of them cant know each other because of how big these creators usually are; i want to build something that solves that. two people who live close to each other love and want to make a certain creator's type of content, what are the existing ways they'd be able to know about each other, if any? it seems like "both need to go viral/get on each other's fyp" seems unrealistic
Worked for 1m 54s
Creator participation is unnecessary for the problem you’re describing. My curation suggestion added a dependency you weren’t asking for. The popular creator can simply be a shared reference point; the people inspired by them supply the community.

And you’re right that waiting to appear on each other’s feeds is an unreliable discovery strategy. Virality isn’t their only option, though.

I checked existing alternatives:
Existing route	What it offers	Friction for your specific scenario
Comments, follower lists, hashtags, and location searches	Places to manually notice someone and inspect their work	You still have to establish their location, aspirations, and willingness to connect
Instagram Friends and Blend	Friends’ activity and shared Reels recommendations in chat contexts	These primarily help people explore content with existing connections. Meta’s descriptions, Blend announcement
Creator communities and local meetups	A place to encounter other creators	Finding someone with your particular creative ambitions still requires introductions or searching. Toronto creator-group example
Creatorland	Creator networking and matching around goals, work, and interests	A genuine adjacent competitor. Its public description doesn’t establish whether it supports your exact shared-inspiration workflow. Creatorland
Creator marketplaces such as Collabstr	Search by niche, content type, and location	Its documented search is oriented toward brands finding creators and packages. Collabstr search
The gap you’re pointing to is more precise than “creators can’t find creators.”

It is:
“Find nearby people who want to create the kind of content I want to create—and who also want to meet creative peers.”

That combines information that is difficult to establish just by watching someone’s account:
- Aspiration: what they want to make next.
- Creative taste: the storytelling, formats, tone, or aesthetics they admire.
- Proximity: whether meeting is practical.
- Intent: whether they welcome a connection.
Someone’s existing posts may reveal only part of that. A beginner might have almost nothing published. An established creator might want to explore a completely different style.

For example, two people in Toronto might both want to make thoughtful, personal videos about learning to build things. Neither has an audience. Neither has posted enough for a recommendation system to identify that ambition. An explicit declaration makes them discoverable before they become successful.

That is the strongest part of your idea.

The reference creator doesn’t need an account on your platform, to endorse anyone, or to curate anything. Members can independently say:
- “I admire this person’s storytelling.”
- “I want to make videos with this pacing.”
- “I’m exploring this subject.”
- “I’d like to meet someone nearby doing something similar.”
Your app connects those declarations. Then their actual work—or a first attempt—helps them decide whether they want to talk.

I’d also preserve why they selected each reference. Two people can admire the same creator for completely different reasons. Conversely, people naming different creators might have highly compatible aspirations. Creator names are useful entry points; the explanation makes matching useful.

My updated assessment: this is a credible discovery problem worth testing, without requiring famous creators to participate. The research supports adjacent competition, rather than a claim that nobody has addressed it.

The next uncertainty is local density and demand: can you recruit enough nearby people who share an aspiration and actually want to connect? Test that with a small cohort before building a large feed.

Your teammates can help recruit that first cohort. Their continued curation should not be necessary for the product to work.
