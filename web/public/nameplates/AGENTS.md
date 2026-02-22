# Nameplate Creation Guide

This guide outlines the steps required to create a new nameplate and integrate it into the Banter system. This is intended to help agents and developers build new nameplates quickly and consistently.

## 1. Create the SVG Asset
- Create a new `.svg` file in the `web/public/nameplates/` directory (e.g., `my-theme.svg`).
- Set the standard dimensions on the `<svg>` tag: `width="600"`, `height="100"`, and `viewBox="0 0 600 100"`.
- **Design Tips**:
  - You can use SVG animations (`<animate>`, `<animateTransform>`), gradients, and patterns to make the nameplate dynamic and interesting.
  - Ensure the design works well as a background. The UI applies a linear-gradient mask that fades the left side of the SVG into the background, so focus the primary visual elements on the right and center.
  - Be mindful of performance; avoid overly complex path calculations if simple shapes will suffice.

## 2. Register the Nameplate in the UI
- Open the settings component file: `web/app/components/settings/UserSettingsPanel.tsx`.
- Locate the `NAMEPLATES` array near the top of the file.
- Add a new entry for your nameplate. The `id` **must** match your SVG filename exactly (excluding the `.svg` extension).
  ```typescript
  const NAMEPLATES = [
    // ... existing nameplates
    { id: "my-theme", label: "My Custom Theme" },
  ];
  ```

## 3. Verification
- Run the web application to preview the nameplate in the User Settings panel. Ensure the text remains legible against your new background.
- Run the standard checks in the `web/` directory to ensure code quality and prevent build errors:
  ```bash
  npm run lint
  npm run build
  ```
