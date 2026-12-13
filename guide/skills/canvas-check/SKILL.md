---
name: canvas-check
description: Check the screen files against the design system and fix what the check finds. Read this skill when the user asks to check the screens, to find or fix deviations from the design system or the library, to make the screens use tokens, or to get the project ready for a review. It runs `canvas check` and tells you what to fix and what to leave.
---

# Check the screens

`canvas check` runs as `AGENTS.md` says. It reads each screen file and finds what the code does against the design system and against the rules of a screen file: an element that is not from the library, an inline `style`, a `className`, a raw value (`'13px'`, `'#667085'`, a number of pixels), an import of the tool other than its runtime, a placeholder text, a note of the author in a text of the screen ("Not drawn: …", "TODO"), a link to a screen that does not exist, a wrong `meta`, a `flow.json` that is not valid, a broken relation, a marker of the block of an option (`canvas-part`) that breaks a rule. It exits with 1 when it finds one. Its notes are not findings: a screen with no control, the components of the app that a screen uses, with the count of the deviations in them. `canvas check -- <screen>` checks one screen. In an app with its own router (the option `screens` of the plugin is a list with `path`) there is no screen file, and the check reads no code of a screen: start at step 5, with the issues files.

1. **Run `canvas check`.** With no finding, say so, and stop.
2. **Read** [Screen files](../../screen-files.md), and `canvas/library/AGENTS.md` with the library skill that it links: the parts and the tokens of the library. At the level `connected` the app has often neither: use "Before the tokens are set up" in [canvas-screen](../canvas-screen/SKILL.md).
3. **Fix each finding in its screen file:**
   - a raw value that is equal to a token: write the token; the screen looks the same;
   - a raw value that is equal to no token: write the nearest token, and name the change that a person can see;
   - a plain element, or a component that is in the screen file itself: build it from the parts of the library, with the same content (a component of the app in a file of its own is not a finding; the check names it in a note);
   - a `className`: replace it with a prop or the override of the library that gives the same look;
   - a note of the author (`author-note`): remove the text from the screen, put at its place what the product shows there (section 5 of `canvas-screen-design`), and give the note in your report;
   - a broken link: the address of the screen that the control leads to, or no link when that screen is not drawn. When the user deleted or renamed the target on the canvas, "A link to a deleted screen" in [Requests](../../requests.md) says how to decide; name each link that you removed or changed in your report.
4. **Leave** a finding that a comment in the file says is intended, a finding that an explicit instruction of the user caused, and a finding that the library cannot do (the one `svg` of a chart). If you cannot tell, leave it and ask.
5. **With the editor open,** read `.canvas/issues/<screen id>.json` of each screen: an issue with `set: "screen"` is a value of the screen file with no token, and an issue of the kind `layout` says that the content is wider than the screen. An issue with `controls` is there in that state only: look at what the code renders for these values. Fix these too. An issue with `set: "library"` is a default of a component: leave it.
6. **Run `canvas check` again,** then the type check or the build of the app (the scripts of its `package.json`).
7. **Report:** what you fixed, what looks different now, and each finding that is left, with its cause.

Change only the screen files, and a component of the app when the user asks for it. Keep the behavior and the controls of a screen as they are. Do not change the library, its theme, its token entry, or `.canvas/tokens.json`.
