# Google Play listing

Text to paste into the Play Console, and the answers its forms ask for.
Kept here so the listing changes in the same commit as the app it describes.

## App name (30 characters max)

Anchor: lessons, habits, money

## Short description (80 characters max)

Keep the lessons you relearn, build habits, and save for what you really want.

## Full description (4000 characters max)

Anchor is a journal for the lessons you keep having to relearn, and a quiet
place for the rest of your life: habits, money, people, goals and books.

LESSONS THAT STICK
Write a lesson and pair it with the quote that captures it. Anchor brings it
back to you one at a time, at widening intervals, until it stops being
something you read and becomes something you are. It counts in reviews, not
days, so nothing piles up while you are away.

HABITS
Small daily habits with a time of day and a streak, checked off with one tap.

MONEY AND THE JAR
Note what you spend in seconds and see what is left for today, where your
money is, and where it went, with charts for the week and the month.

The Jar turns what you do not spend into something you want. Each week you
stay under your limit, what is left pours into the Jar. Add three goals with
a photo, a price and a link, and watch them unlock one by one. Every goal
asks for a little more than its price, so you save even as you treat
yourself. Going over your limit takes from the Jar, and fast food shows you
exactly how much of your next goal it cost.

PEOPLE, GOALS, BOOKS, CALENDAR
Remember what matters about the people in your life, keep your goals in
front of you, read with questions that test what you took in, and plan your
week hour by hour.

YOURS
No ads. No tracking. Your data syncs between your phone and the Anchor
website under your own account, and you can delete the account and
everything in it at any time.

## Category and tags

- Category: Productivity
- Tags: journal, habit tracker, budget, self-improvement

## Links

- Privacy policy: https://<your-domain>/privacy
- Account deletion: https://<your-domain>/delete-account

Until the domain is live, use the Vercel address the app signs in to.

## Data safety form

What the app collects (all of it is sent to Anchor's server, encrypted in
transit, and none of it is used for ads). One type is also shared: the text of
a note goes to an AI provider when you tap Analyze on it.

| Data type (Play's names) | Collected | Why | Optional |
| --- | --- | --- | --- |
| Personal info: Email address | Yes | Account management (sign-in code) | No |
| Personal info: User IDs | Yes | Account management | No |
| Financial info: Other financial info | Yes | App functionality (money entries, budgets, accounts) | Yes |
| Photos and videos: Photos | Yes | App functionality (profile, people and Jar goal photos) | Yes |
| App activity: Other user-generated content | Yes | App functionality (lessons, habits, notes, goals) | No |

- Shared: Other user-generated content, for App functionality. Tapping Analyze
  on a note sends its field, title and text to Google Gemini, Groq, OpenRouter
  or Vercel's AI Gateway. Free plans may keep the text and train on it, so
  answer "shared" rather than rely on the service-provider exemption.
- The Wardrobe (measurements, body video, clothes photos) is on the website
  only, so it is in the privacy policy and not in this form.
- Is all user data encrypted in transit? Yes.
- Can users request that data be deleted? Yes: in the app, on the website, or
  through the account-deletion page.
- Not collected: location, contacts, messages, audio, health, device or
  advertising IDs, crash logs, analytics.
- Photos taken to scan text stay on the phone and are not collected. The
  Jar's goal photos are uploaded with the goal (covered by "Photos" above).
- The price watcher fetches each goal's shop link on the server; a page with
  no machine-readable price has its text sent to Anthropic's Claude API to
  read the price. That is the shop's page, not user data.

## Content rating questionnaire

A utility/productivity app: no violence, sexual content, gambling, drugs or
user-to-user communication. No in-app purchases.

## Target audience

18 and over (it handles money). Not designed for children.

## Permissions to explain if asked

- Camera: taking a photo of a page to scan its text, or of a goal for the Jar.
- Notifications: the one-at-a-time review reminder, habit reminders, money
  reminder.
- Exact alarms (SCHEDULE_EXACT_ALARM): habit and review reminders at a time
  you set. The app falls back to inexact alarms when it is not granted.
- Display over other apps (SYSTEM_ALERT_WINDOW): showing the motto of your own
  plan on the whole screen, only after you allow it. It is a notification
  otherwise.
