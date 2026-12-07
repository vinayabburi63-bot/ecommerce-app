# FirstStep

FirstStep is a fresher-focused job board that refreshes eligible listings from
the public OffCampusJobs4u Telegram channel preview every 15 minutes.

## Run as a Windows desktop app

Install the desktop dependency from the repository root:

```text
npm install
```

Build and launch the desktop app:

```text
cd ..
npm run desktop:start
```

Create a Windows installer with a Start menu entry and desktop shortcut:

```text
npm run desktop:dist
```

Run the generated `release/FirstStep Setup 1.0.0.exe` installer to add FirstStep
to the Start menu and desktop. The desktop app starts its own local
feed service, uses an available localhost port, and opens employer and source
links in the default browser. It does not require MongoDB or payment credentials
for the jobs feed.
