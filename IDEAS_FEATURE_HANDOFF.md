# Ideas Feature — Product Context and Handoff

## Purpose of this document

This document describes a proposed **Ideas** feature for Anchor. It captures the product intent and agreed experience, but deliberately does not prescribe an implementation architecture. Claude should use its existing knowledge of the Anchor codebase to assess the feature, identify conflicts or missing decisions, and plan the implementation safely.

No existing Anchor behavior should be changed merely because it is not described here.

## The problem

The user regularly watches inspirational and educational YouTube videos about subjects such as motivation, philosophy, neuroscience, and science. These videos are meaningful and can influence how the user thinks, but the learning is inconsistent:

- Attention moves from one subject to another.
- Valuable ideas are encountered but gradually forgotten.
- Many subjects feel familiar, but none are studied deeply enough to become usable knowledge.
- Notes can preserve information, but they do not create a consistent process for recalling it.

The goal is not to collect as much information as possible. The goal is to understand selected ideas well enough to remember them and use them practically.

The feature must remain extremely easy to understand and use. Complexity would work against the central problem: inconsistency.

## Core experience

Anchor will have a new section called **Ideas**.

Each idea represents one subject the user wants to understand. An idea includes:

- A title and basic identity.
- One deliberately curated YouTube playlist.
- A list of videos belonging to that learning path.
- Completion state for each video.
- Notes associated with the idea.
- A bank of 30 multiple-choice questions.
- Review history for those questions.
- The current review state and next review time.

The simple user loop is:

1. Choose an idea.
2. Open its YouTube playlist from the web version.
3. Watch the videos and check them off in Anchor.
4. After all required videos are checked, complete a 10-question multiple-choice test.
5. Return for later 10-question reviews when Anchor makes them available.

## Curated playlists

Every idea must be linked to a YouTube playlist. The playlist is a deliberately ordered learning path, not an arbitrary collection of related videos.

The number of videos is not fixed. It should be determined separately for each idea after researching:

- The breadth and difficulty of the subject.
- The minimum material needed for useful understanding.
- Whether each video adds something necessary rather than repeating another source.

A narrow idea might need three videos, while a broader idea might need five, seven, or another reasonable number. The experience should favor the smallest sufficient playlist so that it remains approachable.

Playlist research and creation are content responsibilities and should not be hard-coded around a universal video count.

## Video completion

On the web version, the user can see the videos associated with an idea and manually mark each one as watched.

The initial test becomes available only after all required videos for that idea have been checked as watched. This interaction should remain simple; it does not need elaborate checkpoints or learning-management features.

## Tests and question bank

Each idea has a hidden bank of 30 multiple-choice questions.

Each review activity contains exactly 10 questions. Completing those 10 questions completes the activity; no additional work should be required in that session.

For every question, Anchor must retain whether the user answered it correctly or incorrectly across attempts. The 10-question selection should be adaptive:

- Questions answered incorrectly should be more likely to appear again.
- Repeatedly difficult questions should receive greater priority in future reviews.
- The remaining slots can be selected from the rest of the question bank so that coverage is maintained.
- Selection should not feel repetitive when the user is consistently answering a question correctly.

Although the session may appear varied to the user, it should not be purely random. It should favor the material the user most needs to recall.

## Review schedule

After the first test, subsequent tests become available through expanding review intervals based on a simple forgetting-curve-inspired sequence:

- 1 day after the previous completed test.
- Then 3 days after the next completed test.
- Then 5 days.
- Then 7 days.
- Then 9 days.
- Continue with progressively longer odd-numbered intervals unless the existing product architecture suggests a clearer equivalent that preserves this behavior.

The interval is measured from completion of the preceding review. While waiting, the test is locked and Anchor shows how much time remains before it becomes available.

Question-level incorrect-answer history affects which questions appear, but the agreed product context does not yet require a separate review interval for each individual question.

## Web experience: learning

The web version is the primary learning and management environment. It should allow the user to:

- Browse the list of ideas.
- Open an idea.
- Follow the idea's link to its YouTube playlist.
- See and check off the required videos.
- Read the notes associated with the idea.
- Start an available 10-question test.
- See when a locked test will become available.
- See basic progress and review state.

The exact placement and visual treatment should follow Anchor's existing navigation and design system.

## Mobile experience: remembering

The mobile app intentionally has a smaller scope. It is a recall companion, not the place where the user follows or manages YouTube learning paths.

The mobile app should allow the user to:

- Browse the list of ideas.
- Open an idea.
- Read the notes associated with that idea.
- Start an available 10-question test.
- See the remaining time when the next test is locked.
- See simple progress or review state where useful.
- Receive a notification when a test becomes available.

The mobile app should **not** provide access to the YouTube playlist or the playlist-management/video-watching flow. This keeps the phone experience focused and basic.

### Mobile idea states

An idea should communicate one of two primary review states:

1. **Review available:** the test is ready, with an obvious action to start it.
2. **Waiting:** the test is locked, the next availability time or countdown is visible, and the user's notes remain readable.

After the user completes a test, the idea returns to the waiting state and the next interval begins.

## Notifications

The mobile app should send a notification when an idea's next test becomes available. Tapping the notification should take the user as directly as the existing app architecture permits to the relevant idea or ready test.

Notifications are central to the feature because the phone is the device most consistently available to the user. They should prompt a short recall session, not create a broader or distracting mobile workflow.

Claude should reconcile notification timing, permissions, background delivery, deep-link behavior, and duplicate-notification prevention with Anchor's current mobile architecture.

## Shared state across platforms

Web and mobile represent the same feature and must share the same underlying state, including:

- Ideas and notes.
- Video completion.
- Question banks.
- Test results and question-level correctness history.
- Current review interval.
- Test availability and next review time.

Actions completed on one platform should be reflected on the other. The interfaces have different scopes, but they should not become independent systems.

## Product principles and boundaries

- **Simplicity is the primary constraint.** The visible workflow should remain choose, watch/check, and review.
- Keep complexity behind the interface.
- Do not turn this into a general learning-management system.
- Do not add journaling systems, multiple testing modes, elaborate checkpoints, social features, or other adjacent functionality unless separately approved.
- Mobile is intentionally limited to review, notes, status, and notifications.
- Web owns playlist access and video completion.
- Tests use multiple-choice questions in this version.
- The feature should conform to Anchor's existing visual language rather than introducing a disconnected mini-application.

## Questions for architectural discussion with Claude

Before implementation, Claude should inspect the existing codebase and clarify or propose the safest answers to these questions:

1. Where should Ideas live within the existing web and mobile navigation?
2. Which existing data, authentication, API, state-management, notes, scheduling, and notification systems can be reused?
3. How are the web and mobile applications currently synchronized?
4. Should playlists initially be stored as curated external URLs, or is YouTube account/API integration already available and appropriate?
5. How should ideas, videos, question banks, attempts, per-question results, and review schedules fit the current data model?
6. How should a review become available reliably across time zones and devices?
7. What notification infrastructure already exists, and what is required to support ready-test notifications safely?
8. How should the adaptive 10-question selection be defined so it prioritizes incorrect answers while still covering the full bank?
9. What authoring or import process should be used for curated playlists, notes, and the 30 questions per idea?
10. Which edge cases already have established product patterns—for example, changing a playlist after progress begins, missed reviews, notification permission denial, or completing a test on another device?

## Requested next step

Use this document as product context. First compare it with the existing Anchor implementation and identify any architectural conflicts, missing decisions, or opportunities to reuse established patterns. Then discuss the proposed design and implementation roadmap with the user before changing code.
