# Requirements Definition: ArtFreeGuide

## 1. Project Name
ArtFreeGuide

## 2. Mission (The Great Cause)
"Transforming audio guides from a luxury item into a standard experience for everyone."
By leveraging AI and open web information, this project aims to provide a free, deep art appreciation experience, eliminating the economic and psychological barriers to high-quality museum guidance.

## 3. Target Users
- All museum visitors, especially those who hesitate to pay for official audio guides.
- Curious visitors who want to dive deeper than the standard guided text.
- People who prefer interactive, personalized explanations over static recordings.

## 4. Core Features (MVP)
### 4.1 Work Identification & Input
- Simple input interface for artwork title and artist name.
- (Future) OCR/Image recognition to identify works from photos.

### 4.2 AI Audio Guide Generation
- Generate high-quality, elegant, and accessible explanations based on web information.
- Persona: A knowledgeable, friendly, and inspiring museum curator.

### 4.3 Interactive Deep-Dive (Chat)
- Ability to ask follow-up questions to the AI to explore specific details of the work.
- Context-aware conversation (remembers the work currently being discussed).

### 4.4 Related Work Suggestions
- AI suggests related artworks, artists, or movements to expand the user's appreciation journey.

### 4.5 Text-to-Speech (TTS)
- Convert generated AI text into natural spoken audio.
- Implementation: Initial phase uses browser-native Web Speech API for zero-cost operation.

## 5. Non-Functional Requirements
- **Low/Zero Cost**: Prioritize free-tier APIs (e.g., Gemini Free Tier) and standard web technologies.
- **Performance**: Low latency in response to ensure a smooth museum experience.
- **Accessibility**: Simple, intuitive UI that does not distract from the art.
- **Privacy**: Minimal data collection.


## 6. Visitor-facing guide and sharing (Issue #205)

- Visitor-facing invitation, sharing copy, browser title, metadata and app branding lead with the artwork and audio-guide experience, not the implementation technology. The accessible “About this guide” information discloses AI-assisted guide creation, possible errors, and the need to verify important details against official sources.
- Native sharing and copying a link are distinct actions; both use the same artwork URL with language, mode, speed, optional tour and focused detail. Explicit shared links take precedence over local history. Cancelling native sharing does not cause any fallback action. When sharing/copying is unavailable or fails, show the reason and an independently selectable URL.
- Preserve the existing player, URL compatibility, artwork-specific OG images, language support and the zero-additional-cost architecture. See Issue #205 and its validation checklist. Retrieval-grounded citations are a separate future change (Issue #206).
