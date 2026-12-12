# TicketBox frontend design and audit

## Design direction

A theatre programme puts the lineup first. A box-office ticket makes the event, party size and code quick to find. TicketBox uses those two familiar objects across discovery and booking. The first page spotlights bookable events with photography for each category. Month headings, date stubs and venue names carry the rest of the page. The account pages use the theatre as a side panel on desktop and a compact masthead on phones. National Theatre's date-led listings and Vibrant's motion references informed the hierarchy and feedback. [National Theatre listings](https://events.nationaltheatre.org.uk/), [Vibrant Design print button](https://vibrant.design/feed/gwizovn-print-button-microinteraction).

Three directions were considered for this pass. A tall poster gallery would give each event its own visual but depends on licensed, event-specific artwork. A single-column programme fits short listings but pushes many events down on desktop. The selected layout gives one event the photographic lead, then shows two columns of tickets on larger screens and one on phones. Tuch and colleagues' first-impression experiments informed keeping the surface simple and the controls familiar. They measured visual judgment, so the implementation treats their findings as design guidance. [Tuch et al., visual complexity and prototypicality](https://research.google/pubs/the-role-of-visual-complexity-and-prototypicality-regarding-first-impression-of-websites-working-towards-understanding-aesthetic-judgments/).

## Visual and interaction review, 12 December 2026 UTC

- Visitors can step through the first available event from each category on page one. Controls stay in place, keep keyboard focus and never advance on a timer. Matching search results take over when filters are applied. [WAI carousel pattern](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/).
- Sign-in and registration use a shared photograph and password reveal controls. Visibility changes preserve the typed password. Registration explains the password format before submission. [GOV.UK password input](https://design-system.service.gov.uk/components/password-input/).
- Search now includes the browser’s IANA time zone with date bounds. The API compares calendar days in that zone. A database regression covers the 23-hour day when daylight saving begins in Chicago. Unfiltered requests keep the original contract.
- A result opens a poster with the venue and schedule, and a return link restores the submitted filters. The booking action fits on the first screen at 390 × 844. A quantity over the limit gives an instruction, while the seat count reports the inventory.
- Confirmation opens the issued pass. Booking again requires choosing **Book more tickets**. The previous quantity stays available. **Print ticket** isolates one ticket for paper or PDF even with multiple disclosures open.
- The organizer table pairs the event code with its title. A compact inventory form stays beside each event. Error messages have their own row. The phone layout uses a separate line for seat changes. The editor retains drafts and refreshes the baseline after conflicting edits. Verification distinguishes confirmed, cancelled and started events.

## Audit findings and changes

| Finding | Implemented change |
| --- | --- |
| The always-open filter form pushed the first listing far below the hero. | Search stays visible. Category, venue, dates and price open on demand. The compact hero and month grouping bring the first listing into the initial view on common phone and desktop sizes. [NN/g, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/). |
| An empty search hid active filters, so visitors had to reopen the form or start over. | Each applied filter is a labeled button that removes one constraint, preserves the others in the URL and returns focus to the updated results. Empty and error states keep the applied filters visible. [Baymard, applied-filter overview](https://baymard.com/research-articles/how-to-design-applied-filters). |
| The date, venue, price and primary action competed within the event rows. | The date has a consistent stub, category has an outline glyph and a written label, venue uses the same pin across views, and the price and booking action sit together. The Lucide icons inherit color, have a similar outline weight and are hidden from assistive technology when the text already names their meaning. [Lucide for React](https://lucide.dev/guide/react). |
| Confirmation lacked a saved admission pass, and the review dialog did not collect the attendee name. | Review groups event, venue, local start, quantity and exact total. A single editable lead attendee name starts with the account name. The dialog preserves corrections on retry; success takes focus to the ticket. [GOV.UK, Check answers](https://design-system.service.gov.uk/patterns/check-answers/), [GOV.UK, Names](https://design-system.service.gov.uk/patterns/names/), [WAI-ARIA dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/). |
| My Bookings showed state, with no ticket to open or staff lookup. | Confirmed bookings open a perforated ticket with a QR barcode, readable reference and copy feedback. Staff can paste the reference or use a connected QR reader. Cancelled bookings lose the pass and return a cancelled result when staff check an earlier reference. [Eventbrite check-in guidance](https://www.eventbrite.com/help/en-us/articles/308105/how-can-i-prevent-attendees-from-sharing-the-same-ticket/). |
| The account image slot was empty and crowded forms were harder to scan on mobile. | The shared account shell uses a desktop crop and a single column on narrow screens. Admin uses a table on desktop and cards on phones. Event creation groups event details, schedule and ticket inventory. [WCAG 2.2, Reflow](https://www.w3.org/TR/WCAG22/#reflow). |

## Visual system

Local Archivo at weights 600, 700 and 800 provides the display hierarchy. Local Inter at 400, 500, 600 and 700 handles controls and reading text. Live quantities, totals and inventory use tabular numerals. The stage uses `#32172b`, paper `#f9f4f2`, cards `#fffdfc`, ink `#291d26` and the primary action `#ad2146`.

Computed sRGB contrast is 6.81:1 for the white primary label, 7.01:1 for muted copy on the card, 5.93:1 for muted copy on the panel and 12.15:1 for stage copy. The field edge has 4.28:1 contrast against the card and 3.98:1 against the page. Main controls use a 44px design target and a separate focus outline. [WCAG 2.2, Contrast and Target Size](https://www.w3.org/TR/WCAG22/#target-size-minimum).

The pass reveal uses 180ms of opacity and a five-pixel rise. The confirmation check draws once. Both skip animation with reduced motion. The ticket code stays selectable with system copy when clipboard access fails. The artwork itself stays still. [Transitions.dev](https://transitions.dev/), [Make Interfaces Feel Better](https://github.com/jakubkrehel/make-interfaces-feel-better).

## Theatre artwork

The theatre spotlight and account panel use a 1200 × 800 WebP, 73,424 bytes, generated from TicketBox's previous theatre image. The discovery crop gives the stage a broad frame. The account crop centers the curtain and light. The photographs are decorative category illustrations. The app serves them from its own origin. [Artwork](../frontend/public/theater.webp).

> Edit the reference photo of the empty theatre into a brighter, richer editorial photograph of the same kind of venue just before a performance. Preserve the intimate architectural scale, rows of seats, proscenium, curtain, brass details and believable camera perspective. Show wine-plum velvet seating with visible texture and a softly illuminated burgundy curtain, just slightly parted with warm champagne light and light pooling on the wood stage. Keep the stage and principal light in the middle-right so they remain legible in both a wide hero crop and a narrow vertical crop. Warm practical lights, detail in the shadows, graceful color separation, and realistic architectural photography, with a clean dark-to-light rhythm. Landscape aspect ratio around 3:2. Empty room, no people, no signs, no text, no branding or watermark.

## Ticket and data decisions

One QR barcode identifies a booking for the whole party. The application generates it locally with a four-module quiet zone and prints the same `TBX1:<booking UUID>` reference beside it. The ticket shows the lead attendee name, venue and event details while the encoded payload contains only the booking reference. Staff lookup is read-only and requires an admin account. It checks the booking's recorded status. Admission tracking and repeat-entry prevention would require a separate check-in operation. [DENSO WAVE, QR quiet zone](https://www.qrcode.com/en/howto/code.html), [qrcode.react](https://github.com/zpao/qrcode.react).

Names are stored as booking snapshots. Clients using the assessment's tickets-only request still work and use the account name. Historical bookings keep their original inventory and receive a blank attendee field during migration. The verified on-site needs are a booking reference and one lead name, so the form has no government ID, phone, address or extra email fields. [GOV.UK, Names](https://design-system.service.gov.uk/patterns/names/).

<details>
<summary>Additional category artwork and original prompts</summary>

The built-in OpenAI ImageGen tool produced these images. The app uses local WebP encodings sized for a 1200px-wide spotlight. Each photograph illustrates an event category.

[Concert](../frontend/public/concert.webp)

> Original editorial documentary concert photograph for TicketBox, horizontal 3:2, looking over the shoulders of an excited Indian crowd at an outdoor live music night between dusk and darkness. Wide immersive view from inside the audience. A diagonal of bright warm gold spotlights, rich cherry and carmine stage gels and subtle smoky haze cut across the upper right, contrasting deep aubergine shadows. A few sharply silhouetted hands in the air, the large vibrating sea of people and rims of warm light on the right. Keep human anatomy and hands natural, no prominent faces. Hints of a distant DJ platform, analog photographic texture and gentle motion, authentic joy of being there, no excessive chaos. The strongest subject and highlights are in the middle right half. The left edge is naturally shadowed negative space. Professional live event photography with a tactile filmic look, crisp detail, real photographic scene filling the entire image. No graphics, empty graphic panels, letters, signs, banners, typography, logos, or watermarks.

[Stadium](../frontend/public/stadium.webp)

> Photorealistic original editorial sports photography, landscape 3:2, for a live sports event spotlight. Close to the ground on the grassy edge of a packed outdoor cricket stadium in western India at sunset. We see a graceful curve of lofty stadium seating receding into the distance, crowds rendered as small details, warm old-gold LEDs above the grandstand and an unmistakable lit bank of floodlights against hazy pink-violet sky at the upper middle-right. A sweeping field of emerald grass catches the last warm sun across the lower third. Eye level view from the spectator boundary. Underexposed rich shadowed foreground at the left edge, main visual interest in the right half around the midline for a panoramic crop. Candid documentary architecture shot, true light and texture, atmosphere of anticipation, editorial film grain and restrained bloom, believable venue, unbranded. No prominent players, uniforms, signage, advertising, readable words, text, symbols, logos or watermarks.

[Talks](../frontend/public/conference.webp)

> A single original editorial documentary photograph to represent talks and conferences for a modern event programme. Landscape 3:2. Inside an Indian design conference hall, from the back row over an attentive audience of adults toward a lit, architecturally elegant oak stage. In the right half is one distant silhouetted adult presenter under a soft spotlight, in front of simple tall pleated indigo and amethyst stage curtains. Seen in profile from behind, unidentifiable. Very dim warm gold accents on curved wood walls, plum shadows, handsome natural wood, dark silhouettes, quiet authority. Deliberately keep subject on the right, top middle and center clear, left side naturally in shadow. Believable candid low-light film photography, soft depth of field in foreground, no text or screens with content, logos, charts, signs or watermark. Full bleed photo only.

[Community](../frontend/public/culture.webp)

> Original wide landscape 3:2 editorial photograph for community and culture event listings. A lively evening open-air craft market in western India at blue hour, focus on rich colorful hanging embroidered Kutch textiles with tiny mirror glints, marigold garlands and strings of golden bulbs across an artisan stall on the right middle of frame. Deep burgundy, amber, peacock indigo. A few background adult shoppers in natural silhouette and soft focus. Authentic unposed documentary travel photography, realistic thread texture and warm bokeh. Wider composition with naturally dark shadowed left half and a strong focal point mid-right, to work in a panoramic crop. Full-bleed image, no typography, labels, signage, advertising, logos or watermarks.

</details>
