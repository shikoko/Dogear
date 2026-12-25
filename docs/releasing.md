# Betas and releases

It works the same way as in Tributary and Mathom.

- **A merge into `develop` is a beta,** like `0.2.0-beta.4`. The Build workflow builds the setup, signs it for updates, tests
  it on Windows and publishes it as a pre-release. Copies of Dogear that get betas are offered it (**Settings**,
  **Updates**, **Betas**). The newest five are kept. A merge of only documentation isn't built.
  Then the beta before it is installed on GitHub's Windows machine and has to update itself to the new one.
- **A merge into `main` is a release,** offered to everyone.
- **To try a branch,** open **Actions**, **Build**, **Run workflow** and choose it. The setup is in the run's
  **Artifacts**. It isn't signed for updates.

## The version

Nobody sets it by hand. The labels of the pull requests merged into `develop` since the last release decide it, and the
biggest one counts:

| Label | The next release |
| --- | --- |
| `fix` | 0.2.0 becomes 0.2.1 |
| `feature` | 0.2.0 becomes 0.3.0 |
| `breaking` | 0.2.0 becomes 1.0.0 |

The first release is the version in `package.json`.

## Making a release

1. Write its notes in `docs/release-notes/v<version>.md`, in a pull request into `develop`.
2. Open a pull request from `develop` into `main`, with `.github/release-checklist.md` as its description. The **Ready to
   release** check says which version it is, and fails if the notes aren't there.
3. Merge it with a merge commit. The Build workflow does the rest, and checks what it published.

If a release's build fails, nothing is published. Choose **Re-run failed jobs** on its run.

## The update key

Dogear only installs an update that's signed with its own key. The public half is `plugins.updater.pubkey` in
`src-tauri/tauri.conf.json`. The private half is the secret `TAURI_SIGNING_PRIVATE_KEY` in the repository's `release`
environment, which only `develop` and `main` may use. Without both, betas and releases stop with an error.

To make a key, once, on the maintainer's own computer:

```powershell
npm run tauri signer generate -- -w "$env:USERPROFILE\.tauri\dogear.key"
```

Give it a password, and save that as `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` in the same environment. Keep a copy of the key
and the password somewhere safe. **If they're lost, no installed copy can be updated again:** everyone has to install Dogear
by hand once more.

The setup isn't signed with a Windows certificate, so Windows warns about it when it's downloaded.

## Your own cloud copy's server

Everyone's Dogear puts the [cloud copy](cloud-copy.md)'s server in their Cloudflare account and updates it. The
maintainer's can also be updated from GitHub: after a merge into `develop` that changes it, the **Cloud server** workflow
builds it, tests it and puts it there. So an AI in the cloud has what's new a few minutes later, without a beta and with the
PC off.

It only replaces the server's code. The notes stay, your AI stays signed in, and GitHub never sees Dogear's own key or your
code. A newer server is never replaced by an older one, by GitHub or by Dogear.

It needs two secrets, once. Update Dogear first, as one from before this puts its own server back when it starts.

1. Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) at Cloudflare and choose the server
   called `dogear-` and ten letters and digits. Copy the address of that page from the browser. It starts with
   `dash.cloudflare.com` and ends in `/production`. It isn't the one that Dogear gives your AI.
2. On GitHub, open **Settings**, **Environments**, **release**. Under **Environment secrets**, add `CLOUDFLARE_SERVER` and
   paste the address.
3. Open [Account API tokens](https://dash.cloudflare.com/?to=/:account/api-tokens) at Cloudflare, choose **Create token** and
   then **Start from scratch**. As the scope, choose **Specified Workers** and that server. As the access, choose **Editor**
   and nothing else. Leave it without an expiration.
4. Choose **Review token**, then **Create token**, and copy the key. On GitHub, add it in the same place as
   `CLOUDFLARE_KEY`.
5. To try it, open the newest run of **Cloud server** under **Actions** and choose **Re-run all jobs**.

The key can change this one server and nothing else in your account. But whoever has it could put a server there that gives
them your notes. So it's only in the `release` environment, which only `develop` and `main` can use, and only the step that
puts the server there gets it. If it ever gets out, delete it at Cloudflare.

If you turn the cloud copy off and set it up again, the server has another name: do steps 1 to 4 again. To stop, delete both
secrets.
