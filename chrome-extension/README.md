# CareerPilot AI Chrome Extension

This Manifest V3 extension provides explicit, reviewed autofill support for application forms.

## Installation

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Choose **Load unpacked**.
4. Select this `chrome-extension` directory.

## Configuration

The extension expects the Django API at `http://localhost:8000/api/applications`. Change `API_BASE` in `background/service-worker.js` when using another allowed development origin.

## Security

- Connection requires the user's CareerPilot email and password.
- The password is sent only to the configured CareerPilot API and is not stored.
- The extension stores only a short-lived opaque session token in `chrome.storage.session`.
- Existing field values are never overwritten.
- Password fields and hidden fields are excluded.
- Autofill requires explicit popup action.
- Submission requires explicit user confirmation.
- No form is submitted automatically.

## Supported detection

Conservative generic detection covers name, email, phone, location, LinkedIn, portfolio, GitHub, professional summary and skills labels/names.
Ambiguous fields are not filled.

## Local sample

Open `sample/job-application.html` from a local file or local web server to test detection and protected existing-field behavior without using a real employer website.
