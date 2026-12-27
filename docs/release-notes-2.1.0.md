# VoicePrompt 2.1

Your own keys, voices in the cloud for light laptops, Tamil and Tanglish, a prompt
writer, and your year drawn as one wave of sound.

## Update your app

Open **Settings → App → Check for updates**, choose **Update now**, then select
**Restart to update**. New installations use **VoicePrompt-Setup-2.1.0-x64.exe**
from this release. Your settings, chosen model, history, dictionary, tasks,
timers, alarms and downloaded models are kept.

## It fits your screen

The window now sizes itself to your screen, on every display scale. At 1366 by 768,
and at 125 or 150 percent, nothing is cut off any more, and it opens where and how you
left it. The smallest window is smaller too.

## Your own keys

- **Press the keys you want.** Click the box in **Settings → Voice**, press a key or a
  combination such as Ctrl + Shift + Space, and that's your key. Esc keeps the old one.
  VoicePrompt says so when Windows or your apps need a key, and it's part of first setup.
- **Paste my last text again**, wherever your cursor is now.
- **Take back the last dictation.** It uses the other app's own Undo, and only while
  nothing else has touched the text. If you typed, clicked or changed windows since, it
  removes nothing and says why.

## A voice in the cloud, if you want one

A cloud voice needs no download and almost no memory. Bring your own key from
**Deepgram, Sarvam, Groq, Gemini, AssemblyAI, OpenAI, ElevenLabs, Azure, Speechmatics**
or **Gladia**, in **Settings → Models**.

- **Tamil and Tanglish.** Choose what you speak. Tanglish can arrive in English letters
  or in Tamil letters. VoicePrompt marks the providers that handle each.
- **A meter for today.** See what you used and what's left of the provider's published
  free amount, in the unit that provider counts. Set your own daily limit, and
  VoicePrompt warns you before it and stops there. It counts only what VoicePrompt uses.
- **It's your choice, and it's clear.** Your recording goes to the provider you chose,
  and only after you agree. A model on your computer never switches to the cloud by
  itself. If a cloud voice can't be reached, a model on your computer steps in when you
  have one, and otherwise the recording is kept so that you can try again.

## Prompt mode and editing by voice

Both use Gemini with your own key, and stay off until you turn them on. Only text is sent
to Google, never your voice, and only when you press one of their two keys.

- **Prompt mode:** think out loud, and a clear, structured prompt for your AI coding tool
  lands at your cursor. If Gemini can't answer, you get your own words.
- **Edit by voice:** select some text, press the key, and say "make this shorter" or "fix
  the grammar".

## Voiceprint

Your year as one glowing sound wave. Each day is a peak that grows with every word, in the
colour of the time you talked, from morning to night.

- Zoom from the year down to a single day and its hours, or replay the year from its start.
- See your streak, with two rest days a week, your best day, last week in short, and what
  each cloud provider was used for.
- Save it as a picture. It holds totals only, never a word you said.
- Everything is counted on your computer. Days before this update come from your history,
  so they may be incomplete.

## Every dictation feels like a small win

- Your words land, and you see the seconds they saved, compared with typing 40 words a
  minute.
- Records, streaks and round numbers get a short celebration. Turn it down or off in
  **Settings → Look**.
- **Four new themes to earn:** Lantern, Prism, Comet and Umbra. The 32 themes you have stay
  open to everyone.
- **Six sets of sounds:** Classic, Glass, Marimba, Tape, Arcade and Space.

## Also new

- **A backup** of your voice shortcuts and dictionary, in one file you
  choose. It's checked before anything is brought in, and never holds a key.
- Setup can start without downloading a model.

## Validation limits

The release checks run on hosted Windows computers. They press real keys into another app,
take a dictation back, keep a key in Windows Credential Manager, and update from 2.0.1 and
back. They have no microphone, no graphics processor and **no provider keys**: the cloud
voices and Gemini were tested against stand-ins that follow each provider's documentation,
not against the real services. Physical microphones and keyboards, and the scenes on real
AMD, Intel or NVIDIA graphics, are also unverified. See the
[release record](release-acceptance-2.1.0.md).

Windows binaries remain **unsigned by a Windows publisher** and may show a
SmartScreen warning. The app still verifies the update signature, installer size
and SHA-256 before installing.

## Going back

VoicePrompt 2.0 stays available on the releases page and reads the same data. It doesn't
know combinations or cloud voices, so it goes back to Right Ctrl and to the model on your
computer.
