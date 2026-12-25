# Reading your notes from anywhere

Your AI normally reads the notes on your PC. With the cloud copy it can also read and answer them from the cloud, from your
phone, and while your PC is off. Dogear keeps a private copy of the projects you choose in your own Cloudflare account.
Nobody else runs a server for it.

## Set it up

1. Make an account at [Cloudflare](https://dash.cloudflare.com/sign-up), and turn on two-step sign-in.
2. Turn on **R2**, their storage, in the account's menu. It asks for a card, and charges nothing up to 10 GB.
3. In Dogear's settings, go to **Cloud copy** and choose **Set it up**, then **Open Cloudflare**. The page has everything
   filled in. Press **Continue to summary**, then **Create token**, and copy what it shows.
4. Paste it in Dogear and press **Set up**. A new server can take a few minutes before it answers. Then choose which
   projects to copy.
5. **Copy the address** and **Open Claude**. Press **Add**, then **Add custom connector**, and paste the address. Claude opens
   a page that asks for a code: **Copy the code** in Dogear, and paste it there.

Then say "check Dogear" in any chat with Claude, or in a session in the cloud.

## What leaves your PC

Nothing, until you choose a project. Then its open notes and its test plans:

- what you typed, and what your AI answered,
- the pictures and videos,
- what the app told Dogear about where you were, and the last 300 lines of its log,
- how the commands you ran from a test plan went, with at most 60 lines of what each one printed.

A note is deleted from the copy once you mark it as fixed. A project you turn off is deleted from it too. A picture or video
that your AI sent, and that's in no note, is deleted after a day.

The notes on your PC are always the real ones. What your AI does in the cloud comes to Dogear the next time your PC is on. If
you've changed a note since, the answer isn't taken, and your AI has to read the note again. Only you can mark a note as
fixed.

## What it costs

Nothing. Cloudflare gives 10 GB of storage for free, and sending and deleting cost nothing. Dogear stops copying at 9 GB, and
says which notes are waiting. It also counts what it asks of the storage, and stops before that would cost something.
Everything else it uses is on Cloudflare's free plan, which stops instead of charging.

## Who can read it

- The address can't be guessed, and it gives nothing without the code.
- The key from Cloudflare can only change servers and storage in your account, and see its name. Dogear keeps it with your
  Windows passwords, not in a file.
- Links to pictures and videos work for 15 minutes.
- What your AI reads becomes part of your conversation with it.

## Turn it off

**Turn off and delete the copy** deletes the notes there, the server and its storage. The notes on your PC stay. Uninstalling
Dogear doesn't do this, so turn it off first. You can delete the key at Cloudflare after that, under **My Profile**,
**API Tokens**.
