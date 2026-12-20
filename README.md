# AI Email Assistant for Gmail

A Chrome extension that adds AI features directly inside Gmail:
automatic email classification, one-click summaries,
smart reply suggestions, and phishing/spam checks.
Supports Arabic and English (RTL/LTR).

## Features
- Classifies emails into 9 categories (finance, security, work, ...) with priority
- Summarizes any email in 2-3 sentences with key action items
- Suggests 3 short replies
- Flags suspicious emails with a reason and risk level
- Bilingual UI (Arabic/English)

## Tech Stack
JavaScript, Chrome Extension (Manifest V3), OpenAI API, HTML/CSS

## Installation
1. Clone the repo
2. Open chrome://extensions and enable Developer mode
3. Click "Load unpacked" and select the project folder
4. Open the extension popup and enter your OpenAI API key

## Privacy
Email text is sent to OpenAI for processing. The API key is stored
locally in your browser. No data is stored on any server.

## Author
Mahmoud Anwar Shubayr, IT Support | Riyadh
www.linkedin.com/in/mahmoud-shubayr-ba40541a1

