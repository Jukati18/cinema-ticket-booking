# USE CASE SPECIFICATION

Seat & Booking Module - UC03, UC04, UC07, UC22 (detailed); UC08, UC13, UC15, UC16 (listed)

Version: 1.3  
Project: Cinema Ticket Booking  
Prepared by: Phong Max  
Last Updated: 2026-12-01  
Status: Draft - updated after team review

Business source: web-project-short.pdf, sections 2 to 3.4. Use case IDs and user story IDs follow the submitted draft. Structure follows USE_CASE_SPECIFICATION_TEMPLATE.docx (version 1.1). Policies marked TBD require team agreement.

#### Scope of this Document

| **UC ID** | **Use Case** | **Primary Actor** | **Module** | **Level in this document** |
| --- | --- | --- | --- | --- |
| UC03 | Select and Hold Seats | Guest, Customer | Seat & booking | Detailed (Part II-A) |
| UC04 | Select Popcorn and Drink Combos | Guest, Customer | Seat & booking | Detailed (Part II-A) |
| UC07 | Look Up Ticket by Booking Code | Guest, Customer | Seat & booking | Detailed (Part II-A) |
| UC22 | Release Expired Seat Holds | System | Seat & booking | Detailed (Part II-A) |
| UC08 | Cancel Booking According to Policy | Guest, Customer | Booking + Payment | Listed (Part II-B) |
| UC13 | Manage Cinemas, Auditoriums and Seat Layouts | Admin | Cinema & Showtime | Listed (Part II-B) |
| UC15 | Manage Price Rules and Combos | Admin | Cinema & Showtime | Listed (Part II-B) |
| UC16 | Manage Showtimes | Manager, Admin | Cinema & Showtime | Listed (Part II-B) |

#### Glossary and Common Conventions

| **Term** | **Definition** |
| --- | --- |
| **Booking Session** | One Guest or Customer’s checkout context for one showtime. The system ties changes to the current session. The session can exist before a Booking record is created (UC03-Q09). |
| **Seat Hold** | A temporary reservation of one seat of one showtime. Seats confirmed together share a hold group and expiration time. |
| **Seat Status** | Availability for one showtime: Available (selectable), Held (reserved by a valid hold or an approved payment grace period), Booked (assigned to a confirmed booking), Unavailable (out of service, for example under maintenance or a blocked seat; shown on the map but not selectable, UC03-Q11). Out-of-service seats are never sold (UC13). |
| **Seat Type** | Regular, VIP or Couple. |
| **Showtime Status** | on_sale, started, completed (project brief section 2.2). Statuses before on_sale are TBD. |
| **Booking Code** | A unique code issued for a confirmed booking, used for public lookup (UC07) and policy-based cancellation (UC08). |
| **Display Conventions** | Amounts in VND (for example 95.000 ₫); dates as dd/MM/yyyy and times as HH:mm in the Asia/Ho_Chi_Minh time zone (project brief section 2.3 and 3.4). |
| **Proposed / Confirmed** | Status of data and rules: Proposed = suggested but not yet approved by the team; Confirmed = agreed. |
| **Booking and Payment Status** | Booking lifecycle and payment outcome are tracked separately. A pending payment never by itself makes a seat Booked. |

## PART II-A - DETAILED USE CASES

### UC03 - Select and Hold Seats

#### 1. General Information

| **Field** | **Description** |
| --- | --- |
| **Use Case ID** | UC03 |
| **Use Case Name** | Select and Hold Seats |
| **Description / Goal** | Allow a Guest or Customer to select one or more seats (Regular, VIP or Couple) on the seat map of an on-sale showtime. The system temporarily holds all selected seats for the user's booking session, preventing other users from holding or booking them while the hold remains valid. |
| **Primary Actor** | Guest, Customer |
| **Supporting Actors** | None |
| **Trigger** | The Guest or Customer opens the seat selection screen for a selected showtime (from UC01 / UC02). |
| **Preconditions** | 1. The user has selected a showtime that exists, is in on_sale status and has not started.<br>2. The seat layout of the showtime's auditorium and the ticket prices for the showtime have been configured (UC13, UC15). |
| **Success Postconditions** | 1. All selected seats are held for the user's booking session and have status Held for the showtime.<br>2. No other booking session can hold or book these seats while the hold remains valid.<br>3. The hold expiration time is recorded and shown to the user as a countdown.<br>4. The user can proceed to the next booking step (UC04).<br>5. A booking session has at most one active hold group; any earlier hold of the session is released when a new hold succeeds (UC03-Q08). |
| **Failure Postconditions** | A failed confirmation creates no partial hold and leaves existing holds and bookings unchanged. The system reports current seat availability when the failure is a seat conflict. |

#### 2. Main Flow

| **Step** | **Actor** | **Action / System Response** |
| --- | --- | --- |
| 1 | Guest / Customer | Opens the seat selection screen for the selected showtime. |
| 2 | System | Checks that the showtime is on sale and has not started. Displays seat type, price and current status for each seat in the auditorium. While the user is selecting, keeps availability synchronized without manual reload. |
| 3 | Guest / Customer | Selects one or more Available seats on the seat map. |
| 4 | System | Displays the selected seats with their types and prices, and the total price. |
| 5 | Guest / Customer | Confirms the selected seats. |
| 6 | System | Verifies that sales are open, the showtime has not started, the request limit permits the attempt, and the selection follows the agreed rules. |
| 7 | System | Normalizes the requested selection: removes duplicate seats and confirms that the list is not empty and that each seat is identified by its seat ID. |
| 8 | System | Checks that the showtime is still open, every selected seat belongs to its auditorium and all selected seats are available. Reserves the full group for the current session only if all conditions hold, as one operation. If the session already holds seats (the same showtime when the user changes the selection per Flow 10b, or another showtime per UC03-Q08), the previous hold is released in the same operation, and only if the new hold succeeds. A replacement hold keeps the original expiration time; a first hold for the session gets a new expiration time. |
| 9 | System | Displays a seat hold confirmation and a countdown timer showing the remaining hold time. |
| 10 | System | Allows the user to proceed to UC04 while the hold can still be used for checkout. |

#### 3. Alternative / Exception Flows

##### Flow 2a - Showtime Not Open When Opening Seat Selection

**Flow Type: Exception     Branch From: Main Flow Step 2**

**Condition:** When the user opens the seat selection screen, the showtime is closed for sale or has started.

| **Step** | **Description** |
| --- | --- |
| 2a.1 | System: Detects that the showtime is not open for booking. |
| 2a.2 | System: Keeps seat selection unavailable for this showtime. |
| 2a.3 | System: Informs the user that the showtime is no longer available and offers to return to showtime selection (UC01 / UC02). |

**Outcome:** End the Use Case and offer showtime selection.

##### Flow 5a - User Changes the Selection

**Flow Type:**  Alternative     **Branch From:**  Main Flow Step 5

**Condition:**  Before confirming, the user selects additional seats or deselects seats.

| **Step** | **Description** |
| --- | --- |
| 5a.1 | Guest / Customer: Selects or deselects seats on the seat map. |
| 5a.2 | System: Updates the displayed selected seats, their types and prices, and the total price. If no seat remains selected, the user cannot confirm. |

**Outcome:** If at least one seat remains selected, resume at Step 5. If all seats were deselected, resume at Step 3.

##### Flow 6a - Showtime Not Open for Booking

**Flow Type: Exception     Branch From: Main Flow Step 6**

**Condition:** When the user confirms the selection, the showtime is closed for sale or has started.

| **Step** | **Description** |
| --- | --- |
| 6a.1 | System: Detects that the showtime is not open for booking. |
| 6a.2 | System: Rejects the request without creating any seat hold. |
| 6a.3 | System: Informs the user that the showtime is no longer available and offers to return to showtime selection (UC01 / UC02). |

**Outcome:**  End the Use Case.

##### Flow 6b - Selection Violates Seat Selection Rules

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 6

**Condition:** The selection violates a configured rule, such as the isolated-seat rule defined in UC03-Q04, or an agreed seat limit.

| **Step** | **Description** |
| --- | --- |
| 6b.1 | System: Detects the violated rule. |
| 6b.2 | System: Rejects the request without creating any seat hold. |
| 6b.3 | System: Tells the user which rule is violated and which seats must be changed. |

**Outcome:**  Resume Main Flow at Step 3. Any hold the session already has stays unchanged.

##### Flow 6c - Hold Request Limit Exceeded

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 6

**Condition:**  The booking session has submitted more hold requests than allowed within a short period (limit to be confirmed, see UC03-Q05).

| **Step** | **Description** |
| --- | --- |
| 6c.1 | System: Detects that the hold request limit is exceeded. |
| 6c.2 | System: Rejects the request without creating any seat hold. |
| 6c.3 | System: Informs the user to wait before trying again. |

**Outcome:**  Resume Main Flow at Step 5 after the waiting period; otherwise end the Use Case.

##### Flow 8a - Selected Seats Unavailable

**Flow Type: Exception     Branch From: Main Flow Step 8**

**Condition:** At the final reservation, a requested seat is unavailable for the selected showtime or is outside its auditorium.

| **Step** | **Description** |
| --- | --- |
| 8a.1 | System: Detects the conflict or a seat outside the showtime’s auditorium. |
| 8a.2 | System: Rejects the entire hold request without creating any seat hold. Existing holds and bookings remain unaffected. |
| 8a.3 | System: Refreshes the seat map with the latest availability and notifies the user which selected seats are unavailable. |

**Outcome:**  Resume Main Flow at Step 3. Any hold the session already has stays unchanged.

##### Flow 8b - Sales Close Before Reservation

**Flow Type: Exception     Branch From: Main Flow Step 8**

**Condition:** The showtime closes for sale or starts between verification and the final reservation.

| **Step** | **Description** |
| --- | --- |
| 8b.1 | System: Detects that the showtime is not open for booking. |
| 8b.2 | System: Rejects the request without creating any seat hold. |
| 8b.3 | System: Informs the user that the showtime is no longer available and offers to return to showtime selection (UC01 / UC02). |

**Outcome:**  End the Use Case.

##### Flow 8c - Seat Hold Processing Failure

**Flow Type: Exception     Branch From: Main Flow Step 8**

**Condition:**  The system fails to complete the seat hold operation due to an internal processing error.

| **Step** | **Description** |
| --- | --- |
| 8c.1 | System: Detects that the seat hold operation could not be completed. |
| 8c.2 | System: Ensures that no partial seat hold from the failed operation remains active and that existing holds and bookings are unaffected. |
| 8c.3 | System: Notifies the user that the request could not be completed because of a temporary system error. |
| 8c.4 | Guest / Customer: Chooses to retry the seat hold request. A failure caused by the system does not count towards the hold request limit (UC03-Q05). |

**Outcome:**  Resume Main Flow at Step 6 if the user retries; otherwise end the Use Case without creating any seat hold.

##### Flow 10a - Hold Expires Before the User Proceeds

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 10

**Condition:**  The countdown reaches zero before the user proceeds to the next booking step. (Expiry during later steps is covered by UC03-Q06.)

| **Step** | **Description** |
| --- | --- |
| 10a.1 | System: Detects that the hold has expired; the seats are released as described in UC22. |
| 10a.2 | System: Informs the user that the hold expired and checkout cannot proceed with it. |
| 10a.3 | System: Displays the seat map with the latest seat availability. |

**Outcome:**  Resume Main Flow at Step 2, so that the showtime status and the seat map are checked again.

##### Flow 10b - User Changes or Releases the Hold

**Flow Type:**  Alternative     **Branch From:**  Main Flow Step 10

**Condition:**  While the hold is still active and before payment starts, the user chooses to change the held seats or release them (UC03-Q03).

| **Step** | **Description** |
| --- | --- |
| 10b.1 | Guest / Customer: Chooses to change the seats or to release the hold. |
| 10b.2 | System (release): Releases the whole hold group of the session at once; the seats become Available and any combo selection staged for this hold is discarded. |
| 10b.3 | System (change): Keeps the current hold, shows the seat map with the held seats pre-selected, and lets the user select a new set. The current hold stays valid until the new set is held successfully. |
| 10b.4 | System (change): Informs the user that a changed selection does not extend the original expiration time. |

**Outcome:**  Release: end the Use Case and offer showtime selection (UC01 / UC02). Change: resume Main Flow at Step 3; a successful Step 8 replaces the previous hold atomically. If Step 8 fails or the user abandons the change, the previous hold remains unchanged.

#### 4. Acceptance Criteria

**UC03-AC01 - Seat Map Display**

**Given:**  The user has selected a showtime that is on_sale.

**When:**  The user opens the seat selection screen.

**Then:**  The system displays the seat map showing each seat's type (Regular, VIP, Couple), its price in VND, and its current status (Available, Held, Booked or Unavailable). Unavailable seats cannot be selected.

**UC03-AC02 - Live Seat Status**

**Given:**  The user is viewing the seat map and seat S is Available.

**When:**  Another booking session successfully holds seat S.

**Then:**  Seat S is shown as Held and cannot be selected on the user's seat map within the refresh time defined in UC03-Q07, without the user reloading the page.

**UC03-AC03 - Selection Summary and Total Price**

**Given:**  The seat map is displayed.

**When:**  The user selects or deselects a seat.

**Then:**  The system shows the selected seats with their types and prices, and the total price equals the sum of the prices of all selected seats.

**UC03-AC04 - Successful Seat Hold**

**Given:**  The user has selected a valid showtime and one or more Available seats.

**When:**  The user confirms the seat selection.

**Then:**  The system holds all selected seats for the current booking session, marks them as Held, and records the hold expiration time.

**UC03-AC05 - Guest Seat Hold**

**Given:**  A Guest (not logged in) has selected Available seats.

**When:**  The Guest confirms the selection.

**Then:**  The seats are held for the Guest's booking session in the same way as for a Customer, without requiring login or registration.

**UC03-AC06 - Prevention of Duplicate Seat Holds**

**Given:**  One or more seats are currently held by an active booking session.

**When:**  Another user attempts to hold the same seats.

**Then:**  The system rejects the conflicting request and preserves the existing seat holds.

**UC03-AC07 - Concurrent Hold Requests**

**Given:** Two eligible booking sessions submit otherwise valid selections containing the same currently Available seat.

**When:**  Both requests are processed.

**Then:** Exactly one group is held. The conflicting request follows Flow 8a and creates no hold.

**UC03-AC08 - Atomic Seat Holding**

**Given:**  The user has selected multiple seats, and at least one selected seat is no longer Available.

**When:**  The user confirms the selection.

**Then:**  The system rejects the entire request without creating any partial seat hold.

**UC03-AC09 - Seat Hold Expiration Display**

**Given:**  The user's selected seats have been successfully held.

**When:**  The system displays the seat hold confirmation.

**Then:**  The system displays a countdown timer whose remaining time matches the recorded hold expiration time.

**UC03-AC10 - Showtime No Longer On Sale**

**Given:** A showtime is closed for sale or has already started.

**When:** The user opens seat selection or confirms a previously selected set.

**Then:**  The system rejects the request without creating any hold and informs the user that the showtime is no longer available for booking.

**UC03-AC11 - Seat Selection Rules**

**Given:**  The user has selected seats that violate a seat selection rule such as the isolated-seat rule (UC03-Q04).

**When:**  The user confirms the selection.

**Then:**  The system rejects the request without creating any hold and tells the user which rule is violated.

**UC03-AC11b - Maximum Seats per Session**

**Given:**  The user has selected more seats than the maximum allowed per booking session and showtime (UC03-Q02).

**When:**  The user confirms the selection.

**Then:**  The system rejects the request without creating any hold and tells the user the maximum number of seats.

**UC03-AC12 - Hold Request Limit**

**Given:**  The booking session has reached the hold request limit (UC03-Q05).

**When:**  The user submits another hold request.

**Then:**  The system rejects the request without creating any hold and asks the user to try again later.

**UC03-AC13 - Hold Expiry Before Proceeding**

**Given:**  The user's seats are held and the countdown reaches zero before the user proceeds.

**When:**  The hold expires.

**Then:** The user is told the hold expired and sees the latest seat map. Released seats follow the availability rules in UC22.

**UC03-AC14 - Seat Hold Processing Failure**

**Given:**  The user has selected Available seats and confirmed the selection.

**When:**  The system encounters an internal error while processing the hold request.

**Then:**  The system leaves no partial hold from the failed operation, preserves existing holds and bookings, and informs the user that the operation could not be completed.

**UC03-AC15 - One Active Hold per Session**

**Given:** The booking session already holds seats for showtime A and the user selects Available seats for showtime B.

**When:** The user confirms the selection for showtime B and the hold succeeds.

**Then:** The hold for showtime A is released in the same operation and the session has only the hold for showtime B. If the new hold fails, the hold for showtime A is unchanged (UC03-Q08).

**UC03-AC16 - Change or Release Hold**

**Given:** The session has an active hold and the user has not started payment.

**When:** The user changes the selection, or releases the hold.

**Then:** A changed selection that succeeds replaces the previous hold atomically and keeps the original expiration time; a failed change leaves the previous hold unchanged. A release frees all seats of the hold group immediately and discards the staged combo selection (UC03-Q03).

**UC03-AC17 - Unavailable Seat**

**Given:** A seat is out of service (Unavailable) for the showtime.

**When:** The user views the seat map or submits a request containing this seat.

**Then:** The seat is displayed as Unavailable and cannot be selected; a request containing it is rejected under Flow 8a without creating any hold (UC03-Q11).

#### 5. Related Data - Business Entities and Attributes

| **Business Entity** | **Required Business Attributes** | **Database Table** | **Status** |
| --- | --- | --- | --- |
| **Showtime** | Showtime ID, movie, auditorium, cinema (via auditorium), start and end times, format, sales status | showtimes | Proposed |
| **Auditorium** | Auditorium ID, cinema, room name, operating status, seat layout | auditoriums | Proposed |
| **Seat** | Seat ID, auditorium, row, seat label, seat type (Regular, VIP, Couple), layout position, service status (Available or Unavailable, UC03-Q11) | seats | Proposed |
| **Price Rule** | Rule ID, seat type, showtime format, applicable time and day criteria (TBD), price in VND, scope (TBD), effective period, rule status | price_rules | Proposed |
| **Seat Hold** | Hold ID, hold group reference, showtime, seat, session reference, state, creation time, expiration time (no price is stored; the seat price is recalculated from price rules at checkout, UC03-Q10) | seat_holds | Proposed |
| **Booking Session** | Session reference and ownership, showtime, current hold group, staged combo selection, checkout state | TBD (see UC03-Q09) | Proposed |
| **Booking Seat** | Booking, showtime, seat, agreed seat price in VND, current allocation eligibility (UC08) | booking_seats | Proposed |
| **Booking** | Booking ID, showtime, booking status (for determining whether a seat is booked) | bookings | Proposed |

Database Table names come from the team's table list; entities without a listed table are TBD. All entries stay Proposed until the team confirms them.

#### 6. Business Rules and Open Questions

**Business Rules:**

- **UC03-BR01 - Atomic Seat Holding:**  A seat hold request must either hold all selected seats or hold none of them. Partial holds are not permitted.

- **UC03-BR02 - Exclusive Seat Holding:**  A seat of a showtime can be held by at most one booking session at a time, and cannot be held or booked by another session while an active hold exists or while the seat is Booked.

- **UC03-BR03 - Time-Limited Seat Holding:**  Each successful hold has a defined expiration time (duration: UC03-Q01). Once it expires, the seats are released according to UC22.

- **UC03-BR04 - Seat Availability Validation:** The system checks seat identity, auditorium membership and availability when reserving seats. A stale seat map or a concurrent request cannot result in a duplicate hold.

- **UC03-BR05 - Guest Seat Holding:**  Holding seats does not require login. A Guest and a Customer follow the same rules, and a hold belongs to the booking session, not to a user account.

- **UC03-BR06 - Open Showtime Only:**  Seats can be held only for a showtime that is in on_sale status and has not started.

- **UC03-BR07 - Seat Pricing:**  The price of each seat is determined by the price rules (UC15) for the seat type and the showtime. The total price is the sum of the selected seat prices. Amounts are displayed per the Display Conventions.

- **UC03-BR08 - Abuse Prevention:**  The system limits the number of seats held and the number of hold requests per booking session to prevent holding seats without the intent to buy (limits: UC03-Q02, UC03-Q05).

- **UC03-BR09 - Isolated-Seat Rule:** Validate the selection against the isolated-seat rule referenced in brief §3.2. The team must define the exact edge cases in UC03-Q04 before writing final test fixtures.

**Open Questions:**

- **UC03-Q01 - Seat Hold Duration:**  How long should a seat hold remain valid? Proposed: 10 minutes from a successful hold, covering combo selection, information entry and payment.

- **UC03-Q02 - Maximum Seat Selection:**  What is the maximum number of seats a booking session can hold for one showtime? Proposed: 8.

- **UC03-Q03 - Seat Selection Modification:**  Proposed and modelled in Flow 10b and UC03-AC16: the user can change or release the hold before payment starts. A changed selection replaces the previous hold atomically and does not extend the original expiration time. Releasing frees all seats at once.

- **UC03-Q04 - Seat Selection Rules (TBD):** Define when a selection creates an isolated seat, including row boundaries, aisles and unavailable seats. Define the unit for counting and pricing Couple seats, and whether seat types can be mixed.

- **UC03-Q05 - Hold Request Limits:**  How many hold requests per booking session (or client) within what period trigger the limit in Flow 6c, and for how long is the user blocked?

- **UC03-Q06 - Hold Expiration During Checkout (TBD):** Once the hold expires, it cannot be used for new checkout actions. A payment already in progress follows UC22-Q02 and the UC05 / UC23 handoff.

- **UC03-Q07 - Seat Status Refresh Time:**  What is the maximum delay for the seat map to reflect other users' changes? The brief requires status to be synchronized continuously while selecting; WebSocket real-time updates are an extension. Proposed: within 5 seconds.

- **UC03-Q08 - Multiple Active Holds:**  Proposed and modelled in Step 8, Success Postcondition 5 and UC03-AC15: only one active hold per booking session; a successful hold for another showtime releases the previous one in the same operation.

- **UC03-Q09 - Booking Session and Storage (TBD):** The session is the business context linking the seat hold and staged combo selection to one checkout. The ERD must resolve whether a Booking exists at seat hold or is created at checkout, and whether temporary seat assignments are stored separately. See UC04-Q05 and UC22-Q05 for dependent behavior.

- **UC03-Q10 - Price Changes (TBD):** Agree when the seat price is locked and how a changed price is disclosed before payment. Proposed: seat_holds stores no price; the price shown in UC03 is informational, is recalculated at UC04 / UC05, and is recorded in booking_seats when the Booking is created. The seat amount shown in UC04 must match the current checkout price.

- **UC03-Q11 - Out-of-Service Seats (TBD):** Proposed: an out-of-service seat has status Unavailable, is shown on the map and cannot be selected. Confirm with UC13 whether the status is stored on the seat or set per showtime.

### UC04 - Select Popcorn and Drink Combos

#### 1. General Information

| **Field** | **Description** |
| --- | --- |
| **Use Case ID** | UC04 |
| **Use Case Name** | Select Popcorn and Drink Combos |
| **Description / Goal** | Allow a Guest or Customer who holds seats to add optional popcorn and drink combos, with quantities, to the same booking, so that tickets and food are purchased in one booking. |
| **Primary Actor** | Guest, Customer |
| **Supporting Actors** | None |
| **Trigger** | The user proceeds from a successful seat hold (UC03, Step 10) to the combo selection step. |
| **Preconditions** | The current session has a usable hold for an on_sale showtime from UC03. The combo catalog may be empty. |
| **Success Postconditions** | The current selection (possibly empty) and its amounts are staged in the booking session. The system displays the total and allows the user to proceed to UC05 if the hold is still usable. |
| **Failure Postconditions** | 1. The combo selection of the booking session is not changed by the failed request; no partial selection is saved.<br>2. Seat holds and bookings of all users remain unaffected, except that an expired hold is released per UC22. |

#### 2. Main Flow

| **Step** | **Actor** | **Action / System Response** |
| --- | --- | --- |
| 1 | Guest / Customer | Proceeds to the combo selection step of the current booking session. |
| 2 | System | Verifies that the seat hold of the booking session is still active and displays the remaining hold time. |
| 3 | System | Displays the combos currently offered for this booking, based on the configured offering scope (UC04-Q02). |
| 4 | Guest / Customer | Selects combos and their quantities. |
| 5 | System | Displays the selected combos with quantities and line amounts, and the order total (seat total plus combo total). |
| 6 | Guest / Customer | Confirms the combo selection. |
| 7 | System | Checks the session’s hold, validates quantities and checks current combo availability and prices. An empty selection still requires a usable hold. |
| 8 | System | Saves the entire selection only while the hold is still usable. An empty selection clears any prior selection. Storage follows UC03-Q09 and UC04-Q05. |
| 9 | System | Displays the order summary (seats, combos, total) and allows the user to proceed to the next step (UC05). |

#### 3. Alternative / Exception Flows

##### Flow 2a - Seat Hold Expired

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 2

**Condition:**  The seat hold of the booking session has expired.

| **Step** | **Description** |
| --- | --- |
| 2a.1 | System: Detects that the seat hold has expired; the seats are released as described in UC22. |
| 2a.2 | System: Informs the user that the hold has expired and that no combo selection was saved. |
| 2a.3 | System: Directs the user back to seat selection. |

**Outcome:**  Resume at UC03 Main Flow Step 2.

##### Flow 3a - No Combos Offered

**Flow Type:**  Alternative     **Branch From:**  Main Flow Step 3

**Condition:**  No combo is currently offered for the showtime's cinema.

| **Step** | **Description** |
| --- | --- |
| 3a.1 | System: Informs the user that no combos are available. |
| 3a.2 | Guest / Customer: Chooses to continue without combos, submitting an empty selection. |

**Outcome:** Resume at Step 7. If validation succeeds, save the empty selection at Step 8 and continue at Step 9.

##### Flow 4a - User Skips Combos

**Flow Type:**  Alternative     **Branch From:**  Main Flow Step 4

**Condition:**  The user chooses to continue without selecting any combo.

| **Step** | **Description** |
| --- | --- |
| 4a.1 | Guest / Customer: Chooses to continue without combos. |
| 4a.2 | System: Treats the submitted selection as empty and preserves any saved selection until Step 8 succeeds. |

**Outcome:** Resume at Step 7. If validation succeeds, save the empty selection at Step 8 and continue at Step 9.

##### Flow 5a - User Modifies Combo Selection

**Flow Type:**  Alternative     **Branch From:**  Main Flow Step 5

**Condition:**  Before confirming, the user changes a quantity or removes a combo.

| **Step** | **Description** |
| --- | --- |
| 5a.1 | Guest / Customer: Changes the quantity of a combo or removes it. |
| 5a.2 | System: Updates the selected combos, line amounts and the order total. |

**Outcome:** Resume at Step 6 after the updated summary in Step 5.

##### Flow 7a - Combo Unavailable or Price Changed

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 7

**Condition:**  A selected combo is no longer offered, or its price has changed since it was displayed.

| **Step** | **Description** |
| --- | --- |
| 7a.1 | System: Detects the unavailable or repriced combo. |
| 7a.2 | System: Does not save the combo selection. |
| 7a.3 | System: Refreshes the combo list with current availability and prices and tells the user which combos are affected. |

**Outcome:**  Resume Main Flow at Step 3.

##### Flow 7b - Quantity Limit Exceeded

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 7

**Condition:** A selected quantity is not a positive whole number or exceeds a configured limit (UC04-Q01).

| **Step** | **Description** |
| --- | --- |
| 7b.1 | System: Detects the exceeded limit. |
| 7b.2 | System: Does not save the combo selection. |
| 7b.3 | System: Informs the user of the limit and which selection must be reduced. |

**Outcome:**  Resume Main Flow at Step 4.

##### Flow 7c - Seat Hold Expired During Confirmation

**Flow Type: Exception     Branch From: Main Flow Step 7**

**Condition:** The seat hold is already unusable due to expiry when the submitted selection is validated.

| **Step** | **Description** |
| --- | --- |
| 7c.1 | System: Detects that the seat hold has expired; the seats are released as described in UC22. |
| 7c.2 | System: Does not save the combo selection and informs the user that the hold has expired. |
| 7c.3 | System: Directs the user back to seat selection. |

**Outcome:**  Resume at UC03 Main Flow Step 2.

##### Flow 8a - Combo Selection Save Failure

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 8

**Condition:**  The system fails to save the combo selection due to an internal processing error.

| **Step** | **Description** |
| --- | --- |
| 8a.1 | System: Detects that the selection could not be saved. |
| 8a.2 | System: Ensures that no partial selection is saved and that the previously saved selection, if any, is unchanged. |
| 8a.3 | System: Notifies the user that the request could not be completed because of a temporary system error. |
| 8a.4 | Guest / Customer: Chooses to retry saving the combo selection. |

**Outcome:**  Resume Main Flow at Step 7 if the user retries; otherwise end the Use Case without saving.

##### Flow 8b - Seat Hold Expires Before Saving

**Flow Type: Exception     Branch From: Main Flow Step 8**

**Condition:** The seat hold expires after validation and before the selection is saved.

| **Step** | **Description** |
| --- | --- |
| 8b.1 | System: Detects that the seat hold has expired; the seats are released as described in UC22. |
| 8b.2 | System: Does not save the combo selection and informs the user that the hold has expired. |
| 8b.3 | System: Directs the user back to seat selection. |

**Outcome:**  Resume at UC03 Main Flow Step 2.

#### 4. Acceptance Criteria

**UC04-AC01 - Combo List Display**

**Given:**  The booking session has an active seat hold and combos are offered.

**When:**  The user opens the combo selection step.

**Then:**  The system displays each offered combo with its name, description and unit price in VND.

**UC04-AC02 - Combos Are Optional**

**Given:** The booking session has a usable hold and may already have a saved combo selection.

**When:** The user chooses to continue without combos, including when the catalog is empty.

**Then:** The system validates the hold, saves the empty selection and displays a combo total of 0 ₫. One selection action is sufficient.

**UC04-AC03 - Order Total Calculation**

**Given:**  The booking session has seats with a seat total and the user has selected combos.

**When:**  The user selects combos or changes quantities.

**Then:**  The displayed order total equals the seat total plus the sum of (quantity x unit price) of all selected combos.

**UC04-AC04 - Modify or Remove Combos**

**Given:**  The user has selected one or more combos and has not yet confirmed.

**When:**  The user changes a quantity or removes a combo.

**Then:**  The selected combos, line amounts and order total are updated to reflect the change.

**UC04-AC05 - Combo Selection Saved**

**Given:** The session has a usable hold and the selected combos are offered at the displayed prices with valid quantities.

**When:**  The user confirms the selection.

**Then:**  The system records each selected combo with its quantity and unit price in the booking session, shows them in the order summary, and allows the user to proceed to UC05.

**UC04-AC06 - Unavailable Combo Rejected**

**Given:**  A combo the user selected is no longer offered.

**When:**  The user confirms the selection.

**Then:**  The system does not save the selection, refreshes the combo list and informs the user which combo is unavailable.

**UC04-AC07 - Price Change Detected**

**Given:**  The price of a selected combo has changed since it was displayed.

**When:**  The user confirms the selection.

**Then:**  The system does not save the selection at the old price, displays the updated price and requires the user to confirm again.

**UC04-AC08 - Invalid Quantity**

**Given:** A selected quantity is not a positive whole number or exceeds an agreed limit.

**When:**  The user confirms the selection.

**Then:** The system preserves the saved selection and identifies the invalid quantity.

**UC04-AC09 - Seat Hold Expired**

**Given:**  The seat hold of the booking session has expired.

**When:** The user opens the combo step or confirms a selection, including an empty one.

**Then:** The request saves no selection. The system informs the user of expiry and returns to seat selection. UC22 handles release.

**UC04-AC10 - Save Failure**

**Given:**  The user has confirmed a valid combo selection.

**When:**  The system encounters an internal error while saving.

**Then:**  The system keeps no partial selection, leaves the previously saved selection unchanged, and informs the user that the operation could not be completed.

#### 5. Related Data - Business Entities and Attributes

| **Business Entity** | **Required Business Attributes** | **Database Table** | **Status** |
| --- | --- | --- | --- |
| **Combo** | Combo ID, name, description, unit price in VND, offering status, offering scope (TBD) | combos | Proposed |
| **Booking (In Progress)** | Booking ID, session reference, showtime, lifecycle status, seat subtotal, combo subtotal, total amount | bookings | Proposed |
| **Booking Combo** | Booking, combo, quantity, recorded unit price in VND, line amount (derived) | booking_combos | Proposed |
| **Seat Hold** | Hold ID, hold group reference, showtime, seat, session reference, state, creation time, expiration time (no price is stored; the seat price is recalculated from price rules at checkout, UC03-Q10) | seat_holds | Proposed |
| **Showtime** | Showtime ID, movie, auditorium, cinema (via auditorium), start and end times, format, sales status | showtimes | Proposed |
| **Cinema** | Cinema ID, name, address, city, operating status | cinemas | Proposed |
| **Booking Session** | Session reference and ownership, showtime, current hold group, staged combo selection, checkout state | TBD (UC03-Q09) | Proposed |

Database Table names come from the team's table list; entities without a listed table are TBD. All entries stay Proposed until the team confirms them.

#### 6. Business Rules and Open Questions

**Business Rules:**

- **UC04-BR01 - Combos Are Optional:**  A booking can be completed with seats only; selecting combos is never required.

- **UC04-BR02 - Active Hold Required:**  Combos can be selected only while the booking session has an active seat hold.

- **UC04-BR03 - Offered Combos Only:** Validate that each combo is offered for this booking under the configured offering scope (UC04-Q02).

- **UC04-BR04 - Price Consistency:**  The unit price shown for a combo is the price configured in UC15. The order total is the seat total plus the sum of (quantity x unit price) of the combos. Amounts follow the Display Conventions.

- **UC04-BR05 - Same Rules for Guest and Customer:**  Combo selection does not require login; Guest and Customer follow the same rules.

**Open Questions:**

- **UC04-Q01 - Combo Quantity Limits:**  Is there a maximum quantity per combo and per booking? Proposed: 10 per combo.

- **UC04-Q02 - Combo Scope:**  Are combos offered system-wide or per cinema, and can a combo be restricted by showtime or format? This decides whether Combo is related to Cinema.

- **UC04-Q03 - Effect on Hold Time:**  Does saving the combo selection extend or restart the seat hold countdown? Proposed: no.

- **UC04-Q04 - Selection Persistence:**  If the user returns to seat selection and then comes back, is the saved combo selection retained? Proposed: yes, while the hold is active.

- **UC04-Q05 - Staged Combo Storage (TBD):** Follow the model selected in UC03-Q09. Before a Booking exists, keep the selected combos as part of the session. A Booking Combo record requires a Booking.

- **UC04-Q06 - Price Fixing After Saving:**  Once combos are saved, is their price fixed even if the Admin changes it before payment? Proposed: yes.

### UC07 - Look Up Ticket by Booking Code

#### 1. General Information

| **Field** | **Description** |
| --- | --- |
| **Use Case ID** | UC07 |
| **Use Case Name** | Look Up Ticket by Booking Code |
| **Description / Goal** | Allow a Guest or Customer to view a booking and its ticket information by entering the booking code, without needing an account. |
| **Primary Actor** | Guest, Customer |
| **Supporting Actors** | None |
| **Trigger** | The user opens the ticket lookup function to view a booking. |
| **Preconditions** | The user has a booking code (given after booking or sent with the e-ticket email, UC05 / UC06). |
| **Success Postconditions** | 1. The allowed booking and ticket details are shown, including check-in status. Personal data is masked.<br>2. Lookup leaves booking data unchanged.<br>3. The cancellation action follows UC08 eligibility. |
| **Failure Postconditions** | 1. No booking information is disclosed.<br>2. Booking data is not changed. |

#### 2. Main Flow

| **Step** | **Actor** | **Action / System Response** |
| --- | --- | --- |
| 1 | Guest / Customer | Opens the ticket lookup page. |
| 2 | System | Displays the lookup form asking for the booking code. |
| 3 | Guest / Customer | Enters the booking code and submits the lookup. |
| 4 | System | Validates the format of the booking code and that the user has not exceeded the allowed number of lookup attempts. |
| 5 | System | Finds the matching booking by code and checks whether it is eligible for public lookup under UC07-Q05. |
| 6 | System | Displays the approved booking and ticket fields, including check-in status for each ticket, with masked personal information. The QR display decision remains TBD (UC07-Q04). |
| 7 | System | Offers cancellation (UC08) only for an eligible booking while sales are open, the showtime has not started, no ticket in the booking has been checked in, and the current cancellation policy permits it. |

#### 3. Alternative / Exception Flows

##### Flow 4a - Invalid Booking Code Format

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 4

**Condition:**  The booking code is empty or does not match the booking code format.

| **Step** | **Description** |
| --- | --- |
| 4a.1 | System: Detects the invalid format without searching for a booking. |
| 4a.2 | System: Informs the user that the booking code is invalid and shows the expected format. |

**Outcome:**  Resume Main Flow at Step 3.

##### Flow 4b - Too Many Lookup Attempts

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 4

**Condition:**  The user has exceeded the allowed number of lookup attempts within a period (limit to be confirmed, see UC07-Q03).

| **Step** | **Description** |
| --- | --- |
| 4b.1 | System: Detects that the attempt limit is exceeded. |
| 4b.2 | System: Temporarily refuses further lookups and informs the user to try again later. |

**Outcome:**  End the Use Case; the user can start again after the waiting period.

##### Flow 5a - Booking Not Found

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 5

**Condition:** The code does not match a booking, or the booking is ineligible for public lookup.

| **Step** | **Description** |
| --- | --- |
| 5a.1 | System: Finds no booking eligible for public lookup with the submitted code. |
| 5a.2 | System: Informs the user that no booking was found, using the same message whatever the reason, and discloses no booking information. |

**Outcome:**  Resume Main Flow at Step 3.

##### Flow 6a - Booking Not Active

**Flow Type:**  Alternative     **Branch From:**  Main Flow Step 6

**Condition:** The booking is eligible for lookup under UC07-Q05 but has no active ticket, for example an eligible cancelled booking.

| **Step** | **Description** |
| --- | --- |
| 6a.1 | System: Shows the booking status and its permitted masked summary without active ticket or QR information. |
| 6a.2 | System: Does not offer follow-up actions that do not apply to the status. |

**Outcome:**  End the Use Case.

#### 4. Acceptance Criteria

**UC07-AC01 - Successful Lookup**

**Given:**  A confirmed booking exists and the user (Guest or Customer) is not required to log in.

**When:**  The user enters the correct booking code.

**Then:** The system displays the permitted booking details, payment status and each ticket’s check-in status.

**UC07-AC02 - Personal Information Masked**

**Given:**  The booking has a booker name, email and phone number.

**When:**  The booking details are displayed.

**Then:** The public response and page expose only approved fields. Name, email and phone are masked wherever displayed. Raw contact details and payment instrument data are absent.

**UC07-AC03 - Display Formats**

**Given:**  A booking is displayed.

**When:**  The user views the details.

**Then:**  Amounts use VND (for example 95.000 ₫), dates use dd/MM/yyyy and times use HH:mm in Asia/Ho_Chi_Minh.

**UC07-AC04 - Invalid Code Format**

**Given:**  The user is on the lookup form.

**When:**  The user submits an empty code or a code in the wrong format.

**Then:**  The system does not search, shows that the code is invalid, and discloses no booking information.

**UC07-AC05 - Booking Not Found**

**Given:** The submitted code is well-formed but has no match or matches a booking ineligible for public lookup.

**When:**  The user submits the code.

**Then:** Both cases return the same generic no-booking-found response without disclosing booking data.

**UC07-AC06 - Lookup Attempt Limit**

**Given:**  The user has reached the lookup attempt limit (UC07-Q03).

**When:**  The user submits another lookup.

**Then:**  The system refuses the lookup, asks the user to try again later, and discloses no booking information.

**UC07-AC07 - Non-Active Booking**

**Given:** A cancelled booking is eligible for public lookup under UC07-Q05.

**When:**  The user looks it up by code.

**Then:**  The system shows status Cancelled, shows no active ticket information, and offers no cancel action.

**UC07-AC08 - Follow-up Actions**

**Given:** A booking is confirmed, sales are open, the showtime has not started, no ticket has been checked in and the policy allows cancellation.

**When:** The user looks up the booking.

**Then:** The cancellation action is offered. UC08 rechecks eligibility on confirmation.

**UC07-AC09 - Cancellation Action Unavailable**

**Given:** A booking is otherwise within the cancellation cutoff, but at least one ticket has been checked in, sales are closed, or the showtime has started or completed.

**When:** The user looks up the booking.

**Then:** The allowed ticket information is displayed without a cancellation action.

#### 5. Related Data - Business Entities and Attributes

| **Business Entity** | **Required Business Attributes** | **Database Table** | **Status** |
| --- | --- | --- | --- |
| **Booking** | Booking ID, issued code, showtime, ownership, booking status, booker name, email and phone, total amount, payment outcome, cancellation time | bookings | Proposed |
| **Booking Seat** | Booking, showtime, seat, agreed seat price in VND, current allocation eligibility (UC08) | booking_seats | Proposed |
| **Booking Combo** | Booking, combo, quantity, recorded unit price in VND, line amount (derived) | booking_combos | Proposed |
| **Showtime** | Showtime ID, movie, auditorium, cinema (via auditorium), start and end times, format, open or closed for sale, screening status | showtimes | Proposed |
| **Movie** | Movie ID, Movie Title, Duration | TBD (Catalog module) | Proposed |
| **Cinema** | Cinema ID, name, address, city, operating status | cinemas | Proposed |
| **Auditorium** | Auditorium ID, cinema, room name, operating status, seat layout | auditoriums | Proposed |
| **Seat** | Seat ID, auditorium, row, seat label, seat type (Regular, VIP, Couple), layout position, service status (Available or Unavailable, UC03-Q11) | seats | Proposed |
| **Cancellation Policy** | Confirmed eligibility rules (UC08), policy cutoff and refund terms (TBD) | TBD | Proposed |
| **Ticket** | Ticket reference, associated booking and seat, current check-in status | TBD (candidate: tickets) | Proposed |

Database Table names come from the team's table list; entities without a listed table are TBD. All entries stay Proposed until the team confirms them.

#### 6. Business Rules and Open Questions

**Business Rules:**

- **UC07-BR01 - Booking Code as Credential:**  A Guest needs only the booking code to look up a booking, so codes must be unique and not guessable or sequential (format: UC07-Q01).

- **UC07-BR02 - Limited Disclosure:** Return only approved public fields, mask all displayed personal details and prevent caching the lookup response (brief §3.1). Account history and other protected booking access require their own ownership check.

- **UC07-BR03 - Uniform Not-Found Response:** Return the same generic response for a well-formed code with no eligible match, whether the booking is absent or ineligible. HTTP status codes are specified in OpenAPI.

- **UC07-BR04 - Lookup Attempt Limit:**  The number of lookup attempts per user within a period is limited to prevent guessing of booking codes.

- **UC07-BR05 - Read-Only Lookup:**  Looking up a booking never changes booking data.

- **UC07-BR06 - No Account Required:**  Guest and Customer use the same lookup, without login.

- **UC07-BR07 - Display Conventions:**  Amounts, dates and times follow the Display Conventions.

**Open Questions:**

- **UC07-Q01 - Booking Code Format:**  What are the length and character set of the booking code, and where is it shown to the user (confirmation screen, e-ticket email)?

- **UC07-Q02 - Additional Verification (TBD):** The required guest path starts with the booking code and needs no account. Decide whether policy-sensitive actions such as cancellation need an additional ownership check.

- **UC07-Q03 - Lookup Attempt Limit:**  How many attempts within what period, and how long is the lockout?

- **UC07-Q04 - QR Code on Lookup Page:**  Should the lookup page display the QR code of the e-ticket, or only the details while the QR is sent by email (UC06)? The QR code grants entry, so showing it to anyone who has the code needs a decision.

- **UC07-Q05 - Public Lookup Eligibility (TBD):** Confirm which issued codes remain searchable and for how long. Proposed: include confirmed bookings and a masked status summary for cancelled bookings. Unissued codes have no public lookup result.

- **UC07-Q06 - Masking Details (TBD):** Agree the exact masks for name, email and phone. Public lookup uses the same masking for Guest and Customer.

### UC22 - Release Expired Seat Holds

#### 1. General Information

| **Field** | **Description** |
| --- | --- |
| **Use Case ID** | UC22 |
| **Use Case Name** | Release Expired Seat Holds |
| **Description / Goal** | Automatically release seats whose hold has expired without a completed booking, so that the seats become available again for other Guests and Customers. |
| **Primary Actor** | System (automatic process) |
| **Supporting Actors** | Payment service (through the UC05 / UC23 handoff when payment outcome is needed) |
| **Trigger** | A hold reaches its nominal expiration time or a deferred hold requires reevaluation after a payment outcome or the effective deadline. |
| **Preconditions** | The system has a candidate hold group whose nominal deadline was reached. Current eligibility is checked in Step 2. |
| **Success Postconditions** | Release the eligible hold group and expire its checkout together. The old session cannot use its unpaid combo selection or confirm seats from the expired hold. The seat map reflects current availability. The system records the release and preserves confirmed bookings and other holds. |
| **Failure Postconditions** | An unsuccessful release leaves the hold group and checkout consistent and is retried. A delayed or repeated release cannot affect a confirmed booking or a newer reservation. |

#### 2. Main Flow

| **Step** | **Actor** | **Action / System Response** |
| --- | --- | --- |
| 1 | System | Identifies candidate groups whose nominal expiration time was reached. |
| 2 | System | Checks current release eligibility using the group status, booking confirmation, and payment deadline under UC22-Q02. |
| 3 | System | Releases all seats of the eligible hold group and expires the matching checkout as one business operation. An existing draft Booking is marked expired if retained (UC22-Q05). |
| 4 | System | Makes the old session’s unpaid combo selection unusable. Any historical record follows UC22-Q05. |
| 5 | System | Records the release (hold, seats, showtime, time). |
| 6 | System | Updates the seat map using the current state of the showtime and each seat. A released seat is Available only if it can still be sold and is unclaimed. |
| 7 | System | Informs the affected user on the next checkout interaction. If the showtime can still be booked, offers seat selection again; otherwise offers showtime selection. |

#### 3. Alternative / Exception Flows

##### Flow 2a - Hold Already Converted to a Booking

**Flow Type:**  Alternative     **Branch From:**  Main Flow Step 2

**Condition:**  Payment was completed and the hold was converted into a confirmed booking before the expired hold is processed.

| **Step** | **Description** |
| --- | --- |
| 2a.1 | System: Detects that the hold is no longer Active because it was converted. |
| 2a.2 | System: Leaves the hold and the seats unchanged; the seats remain Booked. |

**Outcome:**  Continue with the next expired hold at Step 2; end the Use Case when none remain.

##### Flow 2b - Payment In Progress

**Flow Type:**  Alternative     **Branch From:**  Main Flow Step 2

**Condition:** Payment is pending and the agreed UC22-Q02 policy grants an unelapsed grace period. This branch is conditional until the policy is confirmed.

| **Step** | **Description** |
| --- | --- |
| 2b.1 | System: Detects the payment in progress. |
| 2b.2 | System: Keeps the group Held only until the agreed effective deadline or the payment outcome, whichever requires an earlier decision. |
| 2b.3 | System: Rechecks eligibility when payment resolves or the deadline arrives. A success can convert only the still-valid hold; a success after release follows UC22-BR06. |

**Outcome:** Re-evaluate this group when the payment outcome arrives or the effective deadline is reached. Other eligible groups can still be processed.

##### Flow 3a - Release Processing Failure

**Flow Type:**  Exception     **Branch From:**  Main Flow Step 3

**Condition:**  The system fails to release the hold due to an internal processing error.

| **Step** | **Description** |
| --- | --- |
| 3a.1 | System: Detects that the hold group and checkout could not be expired together. |
| 3a.2 | System: Retains a consistent hold and checkout state and leaves other holds and bookings unaffected. |
| 3a.3 | System: Records the failure for monitoring. |

**Outcome:**  Await further action; the hold is processed again in the next cycle from Step 1.

#### 4. Acceptance Criteria

**UC22-AC01 - Expired Hold Released**

**Given:** An on-sale showtime has an expired hold group eligible for release, and the seats have no other claim.

**When:**  The release process runs.

**Then:** The group is marked Expired, its checkout can no longer be used, and the seats are Available.

**UC22-AC02 - Released Seat Can Be Held Again**

**Given:** A seat is available after release, the showtime is on sale and the next selection meets UC03 rules.

**When:**  Another user confirms a selection containing the seat (UC03).

**Then:**  The hold succeeds.

**UC22-AC03 - Release Timeliness**

**Given:** An eligible hold group has reached its effective deadline.

**When:**  The tolerance defined in UC22-Q01 has passed.

**Then:** The group has been released by the configured processing tolerance (UC22-Q01). Current availability still depends on the showtime and any later claim.

**UC22-AC04 - Paid Seats Not Released**

**Given:**  A hold was converted into a confirmed booking before its expiration time.

**When:**  The original expiration time passes.

**Then:**  The seats remain Booked and are not released.

**UC22-AC05 - Unexpired Holds Unaffected**

**Given:**  Some holds have not reached their expiration time.

**When:**  The release process runs.

**Then:**  Those holds and their seats remain unchanged.

**UC22-AC06 - Atomic Release**

**Given:**  A booking session holds several seats and its hold has expired.

**When:**  The release process runs.

**Then:** The group and its checkout expire together, or the release is retried without a partial change.

**UC22-AC07 - Seat Map Update**

**Given:** A user is viewing an on-sale showtime and the seats are still sellable and unclaimed after release.

**When:**  The seats are released.

**Then:** The seat map shows Available within the refresh interval in UC03-Q07, without manual reload.

**UC22-AC08 - Owner Informed**

**Given:**  The owner of an expired hold is still in the booking process.

**When:**  The owner next interacts with the booking.

**Then:** The user is informed of expiry and cannot use the old combo selection. The system offers seat selection when sales are open or showtime selection otherwise.

**UC22-AC09 - Release Is Idempotent and Scoped**

**Given:**  Hold H1 was released and a seat of H1 is now held by another session B.

**When:**  The release of H1 is processed again.

**Then:**  Nothing changes: the hold of session B on that seat is unaffected and no error occurs.

**UC22-AC10 - Payment Grace Period If Enabled**

**Given:** A payment is pending at nominal expiry and the agreed policy grants a grace period.

**When:**  The release process runs.

**Then:** The group remains Held while the approved period is active. Release eligibility is rechecked on payment outcome or when the period ends.

**UC22-AC11 - Release Failure**

**Given:** A hold group is eligible for release.

**When:** A processing error interrupts the release.

**Then:** The hold group and checkout remain consistent, and the system retries release.

UC22-AC12 - Late Payment Success  
Given: A hold group has been released and its seats may have been reserved again.  
When: A successful payment result arrives for the expired checkout.  
Then: The result does not confirm that booking or change the newer reservation. The payment is sent for reconciliation under UC22-Q02.

#### 5. Related Data - Business Entities and Attributes

| **Business Entity** | **Required Business Attributes** | **Database Table** | **Status** |
| --- | --- | --- | --- |
| **Seat Hold** | Hold ID, hold group reference, showtime, seat, session reference, state, creation time, expiration time (no price is stored; the seat price is recalculated from price rules at checkout, UC03-Q10) | seat_holds | Proposed |
| **Booking (In Progress)** | Booking ID, session reference, showtime, lifecycle status, seat subtotal, combo subtotal, total amount | bookings | Proposed |
| **Booking Seat** | Booking, showtime, seat, agreed seat price in VND, current allocation eligibility (UC08) | booking_seats | Proposed |
| **Seat** | Seat ID, auditorium, row, seat label, seat type (Regular, VIP, Couple), layout position, service status (Available or Unavailable, UC03-Q11) | seats | Proposed |
| **Showtime** | Showtime ID, movie, auditorium, cinema (via auditorium), start and end times, format, sales status | showtimes | Proposed |
| **Payment** | Payment reference, booking or session reference, authoritative outcome, outcome time, reconciliation state (TBD) | TBD (Payment service database) | Proposed |
| **Booking Session** | Session reference and ownership, showtime, current hold group, staged combo selection, checkout state | TBD (UC03-Q09) | Proposed |
| **Booking Combo** | Booking, selected combo and quantity (if already recorded) | booking_combos | Proposed |

Database Table names come from the team's table list; entities without a listed table are TBD. All entries stay Proposed until the team confirms them.

#### 6. Business Rules and Open Questions

**Business Rules:**

- **UC22-BR01 - Release on Expiry:** Release any unconverted group at its effective deadline, subject to the agreed UC22-Q02 policy and release tolerance in UC22-Q01.

- **UC22-BR02 - Atomic Release:** Expiring a hold group and invalidating its checkout are one business outcome. A retry addresses only the original group.

- **UC22-BR03 - Confirmed Bookings Protected:**  A hold converted into a confirmed booking, and its seats, are never released by this use case.

- **UC22-BR04 - Release Is Scoped to Its Own Hold:**  Releasing a hold affects only the seats of that hold and never a newer hold of another session on the same seat; repeating the release has no further effect.

- **UC22-BR05 - Payment Outcome:** UC05 and UC23 determine when payment failure or timeout ends checkout. Reuse the same scoped release rule when they require release.

- **UC22-BR06 - One Outcome Per Hold:** Payment confirmation and release are mutually exclusive for the same hold group. A payment that misses the effective deadline cannot issue a ticket or reclaim seats, even if release processing is still pending. The payment owner handles reconciliation under UC22-Q02.

**Open Questions:**

- **UC22-Q01 - Release Tolerance (TBD):** Agree the maximum processing delay from the effective expiration deadline. Proposed: 60 seconds. Use UC03-Q07 for the separate seat-map refresh interval.

- **UC22-Q02 - Payment Boundary (TBD):** Agree whether a pending payment gets a bounded grace period, when it ends, and how success, failure, timeout and late success are reconciled with UC05 / UC23. Proposed baseline: release at the original deadline unless a grace period is explicitly approved. The payment owner must define the late-payment reconciliation action.

- **UC22-Q03 - Hold and Showtime Start:**  Must a hold end no later than the showtime start? Proposed: yes.

- **UC22-Q04 - Expiry Notification:**  Is the on-screen notice (countdown and message on next interaction) enough, or is another channel needed?

- **UC22-Q05 - Expired Draft Retention (TBD):** After UC03-Q09 resolves when a Booking exists, decide whether to retain any expired Booking and combo records for history and for how long. Old selections are unusable after expiry.

## PART II-B - LISTED USE CASES

The register below records the assigned summary-level cases. The Related Data Register gives their proposed attributes.

| **UC ID** | **Use Case Name** | **Actors** | **Module** | **Goal** | **Related Tables** |
| --- | --- | --- | --- | --- | --- |
| UC08 | Cancel Booking According to Policy | Primary: Guest, Customer<br>Supporting: Payment service when a refund is due | Booking + Payment | Use the booking code to request cancellation without an account. Recheck sales, showtime and check-in status and the policy cutoff on confirmation. If eligible, cancel once and request a refund only as the policy allows. | bookings, booking_seats, booking_combos, showtimes. Ticket mapping and payment entities are TBD. |
| UC13 | Manage Cinemas, Auditoriums and Seat Layouts | Primary: Admin | Cinema & Showtime | Create, edit and deactivate cinemas, their auditoriums, and the seat layout (Regular, VIP, Couple seats) of each auditorium. | cinemas, auditoriums, seats |
| UC15 | Manage Price Rules and Combos | Primary: Admin | Cinema & Showtime | Configure the ticket price table (price rules by seat type, format and time) and the popcorn and drink combos offered to customers. | price_rules, combos |
| UC16 | Manage Showtimes | Primary: Manager, Admin | Cinema & Showtime | Create and edit showtimes by assigning a movie and an auditorium, without overlapping another showtime of the same auditorium. A Manager can only act on the cinema he or she manages; status changes are handled in UC17. | showtimes, auditoriums, cinemas; TBD for Movie |

#### Scope Notes for Listed Use Cases

UC08. Verify the cancellation credential and recheck eligibility on confirmation. Reject cancellation once sales are closed, even before start time, once the showtime has started or completed, or once any ticket in the booking has been checked in. An eligible confirmed booking can be cancelled once, only within the policy cutoff. Rejecting a request leaves the booking and tickets unchanged and creates no refund. The cutoff duration, refund terms, refund failure handling, and when cancelled seats may be resold remain TBD.

UC13. Restrict management to Admin. A layout change must preserve the seats referenced by existing tickets and active holds. The team must agree how layout changes take effect for scheduled showtimes (TBD).

UC15. Configure price rules and combo offerings. Rule priority, schedule dimensions, cinema scope and how edits affect active quotes are TBD. Issued booking totals come from the prices recorded for that booking.

UC16. Validate the movie, auditorium and screening interval. Prevent overlapping screenings in the same auditorium, including concurrent updates. Enforce the Manager’s assigned cinema on the server for both existing and target resources. Scheduling buffer and pre-sale status are TBD. Apply pagination and the brief’s maximum page size of 100 to management lists in scope (§3.1 and §3.3).

## PART III - USE CASE REGISTER & USER STORIES

**1. Use Case Register**

| **UC ID** | **Use Case Name** | **Primary Actor** | **One-line User Story** | **Related Business Entities** | **Status** |
| --- | --- | --- | --- | --- | --- |
| UC03 | Select and Hold Seats | Guest, Customer | As a Guest or Customer, I want my selected seats held with a visible countdown, so that I have time to finish checkout. | Showtime, Auditorium, Seat, Price Rule, Seat Hold, Booking Session, Booking Seat, Booking | Draft |
| UC04 | Select Popcorn and Drink Combos | Guest, Customer | As a Guest or Customer, I want to add optional popcorn and drink combos to my booking, so that I can order them with my tickets. | Combo, Booking (In Progress), Booking Combo, Seat Hold, Showtime, Cinema, Booking Session | Draft |
| UC07 | Look Up Ticket by Booking Code | Guest, Customer | As a Guest or Customer, I want to look up my ticket by booking code without logging in, so that I can review the booking details. | Booking, Booking Seat, Booking Combo, Showtime, Movie, Cinema, Auditorium, Seat, Cancellation Policy, Ticket | Draft |
| UC08 | Cancel Booking According to Policy | Guest, Customer | As a Guest or Customer, I want to request cancellation by booking code, so that I can cancel an eligible booking and receive any refund allowed by policy. | Booking, Booking Seat, Booking Combo, Showtime, Cancellation Policy, Refund, Ticket | Draft |
| UC13 | Manage Cinemas, Auditoriums and Seat Layouts | Admin | As an Admin, I want to manage each cinema’s auditoriums and seat layouts, so that screenings can use correctly configured rooms. | Cinema, Auditorium, Seat | Draft |
| UC15 | Manage Price Rules and Combos | Admin | As an Admin, I want to configure ticket price rules and combo offerings, so that checkout uses the configured prices and products. | Price Rule, Combo | Draft |
| UC16 | Manage Showtimes | Manager, Admin | As a Manager or Admin, I want to schedule a movie in an auditorium without overlapping another screening, so that the room is available at the scheduled time. | Showtime, Auditorium, Cinema, Movie | Draft |
| UC22 | Release Expired Seat Holds | System | As a Guest or Customer choosing seats, I want expired reservations released automatically, so that I can select seats that become available again. | Seat Hold, Booking (In Progress), Booking Seat, Seat, Showtime, Payment, Booking Session, Booking Combo | Draft |

**2. User Story Format**

**As a [user role],**

**I want [desired goal or capability],**

So that [expected benefit or value].

**Rules:**

- Each User Story should focus on one specific goal or need.

- Clearly identify the Actor and the value they receive.

- Do not describe detailed processing steps as in the Main Flow.

**3. Related Data Register**

| **UC ID** | **Business Entity** | **Required Attributes** | **Database Table** | **Confirmation** |
| --- | --- | --- | --- | --- |
| UC03 | Showtime | Showtime ID, movie, auditorium, cinema (via auditorium), start and end times, format, sales status | showtimes | Proposed |
| UC03 | Auditorium | Auditorium ID, cinema, room name, operating status, seat layout | auditoriums | Proposed |
| UC03 | Seat | Seat ID, auditorium, row, seat label, seat type (Regular, VIP, Couple), layout position, service status (Available or Unavailable, UC03-Q11) | seats | Proposed |
| UC03 | Price Rule | Rule ID, seat type, showtime format, applicable time and day criteria (TBD), price in VND, scope (TBD), effective period, rule status | price_rules | Proposed |
| UC03 | Seat Hold | Hold ID, hold group reference, showtime, seat, session reference, state, creation time, expiration time | seat_holds | Proposed |
| UC03 | Booking Session | Session reference and ownership, showtime, current hold group, staged combo selection, checkout state | TBD (see UC03-Q09) | Proposed |
| UC03 | Booking Seat | Booking, showtime, seat, agreed seat price in VND, current allocation eligibility (UC08) | booking_seats | Proposed |
| UC03 | Booking | Booking ID, showtime, booking status (for determining whether a seat is booked) | bookings | Proposed |
| UC04 | Combo | Combo ID, name, description, unit price in VND, offering status, offering scope (TBD) | combos | Proposed |
| UC04 | Booking (In Progress) | Booking ID, session reference, showtime, lifecycle status, seat subtotal, combo subtotal, total amount | bookings | Proposed |
| UC04 | Booking Combo | Booking, combo, quantity, recorded unit price in VND, line amount (derived) | booking_combos | Proposed |
| UC04 | Seat Hold | Hold ID, hold group reference, showtime, seat, session reference, state, creation time, expiration time | seat_holds | Proposed |
| UC04 | Showtime | Showtime ID, movie, auditorium, cinema (via auditorium), start and end times, format, sales status | showtimes | Proposed |
| UC04 | Cinema | Cinema ID, name, address, city, operating status | cinemas | Proposed |
| UC04 | Booking Session | Session reference and ownership, showtime, current hold group, staged combo selection, checkout state | TBD (UC03-Q09) | Proposed |
| UC07 | Booking | Booking ID, issued code, showtime, ownership, booking status, booker name, email and phone, total amount, payment outcome, cancellation time | bookings | Proposed |
| UC07 | Booking Seat | Booking, showtime, seat, agreed seat price in VND, current allocation eligibility (UC08) | booking_seats | Proposed |
| UC07 | Booking Combo | Booking, combo, quantity, recorded unit price in VND, line amount (derived) | booking_combos | Proposed |
| UC07 | Showtime | Showtime ID, movie, auditorium, cinema (via auditorium), start and end times, format, open or closed for sale, screening status | showtimes | Proposed |
| UC07 | Movie | Movie ID, Movie Title, Duration | TBD (Catalog module) | Proposed |
| UC07 | Cinema | Cinema ID, name, address, city, operating status | cinemas | Proposed |
| UC07 | Auditorium | Auditorium ID, cinema, room name, operating status, seat layout | auditoriums | Proposed |
| UC07 | Seat | Seat ID, auditorium, row, seat label, seat type (Regular, VIP, Couple), layout position, service status (Available or Unavailable, UC03-Q11) | seats | Proposed |
| UC07 | Cancellation Policy | Confirmed eligibility rules (UC08), policy cutoff and refund terms (TBD) | TBD | Proposed |
| UC07 | Ticket | Ticket reference, associated booking and seat, current check-in status | TBD (candidate: tickets) | Proposed |
| UC22 | Seat Hold | Hold ID, hold group reference, showtime, seat, session reference, state, creation time, expiration time | seat_holds | Proposed |
| UC22 | Booking (In Progress) | Booking ID, session reference, showtime, lifecycle status, seat subtotal, combo subtotal, total amount | bookings | Proposed |
| UC22 | Booking Seat | Booking, showtime, seat, agreed seat price in VND, current allocation eligibility (UC08) | booking_seats | Proposed |
| UC22 | Seat | Seat ID, auditorium, row, seat label, seat type (Regular, VIP, Couple), layout position, service status (Available or Unavailable, UC03-Q11) | seats | Proposed |
| UC22 | Showtime | Showtime ID, movie, auditorium, cinema (via auditorium), start and end times, format, sales status | showtimes | Proposed |
| UC22 | Payment | Payment reference, booking or session reference, authoritative outcome, outcome time, reconciliation state (TBD) | TBD (Payment service database) | Proposed |
| UC22 | Booking Session | Session reference and ownership, showtime, current hold group, staged combo selection, checkout state | TBD (UC03-Q09) | Proposed |
| UC22 | Booking Combo | Booking, selected combo and quantity (if already recorded) | booking_combos | Proposed |
| UC08 | Booking | Booking ID, issued code, showtime, ownership, booking status, booker name, email and phone, total amount, payment outcome, cancellation time | bookings | Proposed |
| UC08 | Booking Seat | Booking, showtime, seat, agreed seat price in VND, current allocation eligibility (UC08) | booking_seats | Proposed |
| UC08 | Booking Combo | Booking, combo, quantity, recorded unit price in VND, line amount (derived) | booking_combos | Proposed |
| UC08 | Showtime | Showtime ID, movie, auditorium, cinema (via auditorium), start and end times, format, open or closed for sale, screening status | showtimes | Proposed |
| UC08 | Cancellation Policy | Confirmed eligibility rules (UC08), policy cutoff and refund terms (TBD) | TBD | Proposed |
| UC08 | Refund | Refund reference, booking, amount, processing outcome (TBD) | TBD (Payment service database) | Proposed |
| UC08 | Ticket | Ticket reference, associated booking, current check-in status | TBD (candidate: tickets) | Proposed |
| UC13 | Cinema | Cinema ID, name, address, city, operating status | cinemas | Proposed |
| UC13 | Auditorium | Auditorium ID, cinema, room name, operating status, seat layout | auditoriums | Proposed |
| UC13 | Seat | Seat ID, auditorium, row, seat label, seat type (Regular, VIP, Couple), layout position, service status (Available or Unavailable, UC03-Q11) | seats | Proposed |
| UC15 | Price Rule | Rule ID, seat type, showtime format, applicable time and day criteria (TBD), price in VND, scope (TBD), effective period, rule status | price_rules | Proposed |
| UC15 | Combo | Combo ID, name, description, unit price in VND, offering status, offering scope (TBD) | combos | Proposed |
| UC16 | Showtime | Showtime ID, movie, auditorium, cinema (via auditorium), start and end times, format, sales status | showtimes | Proposed |
| UC16 | Auditorium | Auditorium ID, cinema, room name, operating status, seat layout | auditoriums | Proposed |
| UC16 | Cinema | Cinema ID, name, address, city, operating status | cinemas | Proposed |
| UC16 | Movie | Movie ID, Movie Title, Duration (to compute End Time) | TBD (Catalog module) | Proposed |

**Rules:**

- Identify the relevant Business Entities for each Use Case, where applicable.

- List only the Attributes required for the business purpose of the Use Case.

- Mark unconfirmed information as Proposed.

- Once the project manager completes Database Design, update Database Table and review the Attribute lists.

**4. Reviewed User Stories (US04 to US11, US21, US23 to US25)**

User Story IDs do not match Use Case IDs (for example, US04 belongs to UC03), so the related Use Case is stated for each story, as the template requires. The IDs are kept unchanged because other modules refer to them.

| **ID** | **Revised User Story** | **Use Case** | **Review Note** |
| --- | --- | --- | --- |
| US04 | As a Guest or Customer, I want the seat map to update availability while I choose, so that I can see which seats are still available. | UC03 | UC03-AC01 and AC02 also cover seat type and displayed price. |
| US05 | As a Guest or Customer, I want to choose multiple eligible seats for one showtime, so that my group can sit together. | UC03 | UC03-AC11 and AC11b cover configured seat rules and the maximum seats. Isolated-seat and Couple-seat details are TBD in UC03-Q04. |
| US06 | As a Guest or Customer, I want my selected seats held with a visible countdown, so that I have time to finish checkout. | UC03 | UC03-AC04, AC07, AC09 and AC16 cover successful holds, concurrent requests, the countdown and changing or releasing a hold. |
| US07 | As a Guest or Customer choosing seats, I want expired reservations released automatically, so that I can select seats that become available again. | UC22 | UC22-AC02 and AC07 cover resale eligibility and the updated seat map. |
| US08 | As a Guest or Customer, I want to add optional popcorn and drink combos to my booking, so that I can order them with my tickets. | UC04 | UC04-AC02 and AC03 cover skipping combos and calculating quantities and totals. |
| US09 | As a Guest, I want to complete a ticket purchase without an account, so that I can book without registering. | UC03, UC04, UC05, UC06 | The purchase spans seat hold, optional combos, contact information and payment, and ticket delivery. UC07 is a separate post-purchase lookup. |
| US10 | As a Guest or Customer, I want to look up my ticket by booking code without logging in, so that I can review the booking details. | UC07 | UC07-AC01 and AC02 cover successful lookup and masking. Retention is TBD. |
| US11 | As a Guest or Customer, I want to request cancellation by booking code, so that I can cancel an eligible booking and receive any refund allowed by policy. | UC08 | See UC08 for the confirmed sales, showtime and check-in gates. The exact cutoff and refund terms remain TBD. |
| US21 | As an Admin, I want to manage each cinema’s auditoriums and seat layouts, so that screenings can use correctly configured rooms. | UC13 | The scope includes cinema setup and Regular, VIP and Couple seats. |
| US23 | As an Admin, I want to configure ticket price rules and combo offerings, so that checkout uses the configured prices and products. | UC15 | Ticket pricing and combo offerings share UC15. Rule priority and price lock timing are TBD. |
| US24 | As a Manager or Admin, I want to schedule a movie in an auditorium without overlapping another screening, so that the room is available at the scheduled time. | UC16 | The Manager is restricted to the assigned cinema (US25). |
| US25 | As a Manager, I want to manage showtimes, check in tickets, and view audience lists, bookings and reports for my assigned cinema, so that I can operate that cinema within my permissions. | UC16 and related cinema operations (cross-cutting) | The server enforces assigned-cinema scope on protected actions and data access (brief §§2.1 and 3.1). |

Database mappings remain Proposed pending ERD approval. Resolve the auditorium and price-rule table names, the storage of temporary holds versus booked seats, and the ticket mapping before migrations.

## PART IV - REVIEW CHECKLIST

| **Checklist Item** | **Result** | **Remark** |
| --- | --- | --- |
| Every Use Case has a unique ID that follows the naming convention. | Met |  |
| Each Use Case Name clearly reflects the Actor's goal. | Met | Verb + object. |
| Primary Actor and Supporting Actors are appropriately identified. | Met | UC22: primary actor is the System. |
| Preconditions and Postconditions are clearly specified. | Met |  |
| The Main Flow fully describes the successful path. | Met |  |
| Alternative / Exception Flows reference the correct Main Flow steps. | Met | Branch steps checked against each Main Flow. |
| Each branch has a clear Condition and Outcome. | Met |  |
| Acceptance Criteria follow the Given-When-Then format. | Met |  |
| Acceptance Criteria are testable and unambiguous. | Partly | Open policy values still need final test parameters. The draft states which outcomes depend on them. |
| Relevant Business Entities and Attributes have been identified. | Met |  |
| Unspecified Database Tables are marked TBD. | Met | Table names given by the team are filled in; others are TBD. |
| Unconfirmed Business Rules are recorded under Open Questions. | Met | Unresolved choices are marked TBD or referenced from Business Rules and Acceptance Criteria. |
| The Use Case Register includes all Use Cases within the agreed scope. | Met | UC03, 04, 07, 22 (detailed) and UC08, 13, 15, 16 (listed). |
| User Stories are consistent with their related Use Case goals. | Met | All 12 assigned stories retain their IDs and reference their related use cases. |
| The document follows consistent terminology and formatting conventions. | Met | See Glossary. |

## PART V - REVIEW LOG

Original UC03 review notes from version 1.0 are retained below for context.

| **#** | **Finding** | **Change Made** |
| --- | --- | --- |
| 1 | Header block (version, project, author, date, status) from the template was missing. | Added at the top of the document. |
| 2 | Main Flow, branches and Business Rules were free text, not the template's tables and lists. | Rebuilt using the template's Step / Actor / Action table, Step / Description branch tables and BR / Q lists. |
| 3 | Precondition 'showtime is available for booking' was vague. | Now: showtime in on_sale status and not started (brief section 2.2). Added Flow 6a and UC03-AC10. |
| 4 | The brief requires seat status to be synchronized continuously while selecting; UC03 did not mention it. | Added to Step 2, UC03-AC02 and UC03-Q07. |
| 5 | Missing business checks: seat selection rules (isolated seat, couple seat, maximum seats) and protection against bogus holds (rate limit). | Added Flows 6b and 6c, UC03-BR08, UC03-AC11 and UC03-AC12, and UC03-Q02, Q04, Q05. |
| 6 | Hold expiry while the user is still on the screen was not covered (US06, US07). | Added Flow 10a and UC03-AC13, linked to UC22. |
| 7 | Step 6 mixed several checks; flows 6a and 7a were numbered against it. | Verification split into Steps 6 and 7 (one action per step). Old 6a, 7a are now 7a, 8a; resume point of 7a changed to Step 3 because the map is already refreshed. |
| 8 | Acceptance criteria missed concurrency, Guest hold, price total and the new flows. | Criteria extended from 6 to 14 (17 in version 1.3); the original 6 were kept (reworded) and AC06 'Seat Availability Display' became AC01. |
| 9 | Related Data: 'Seat Price' was a Seat attribute, but prices come from price rules (UC15); 'Booking Status' of a showtime was ambiguous; 'Selected Seat IDs' in a hold was a list. | Added Price Rule; renamed to Showtime Status; a hold now refers to one seat. Added Booking Seat (needed to know Booked seats). Table names filled from the team's list; status stays Proposed. |
| 10 | BR05 was ambiguous: a Customer is by definition logged in. | Reworded: no login needed, same rules, the hold belongs to the booking session. |
| 11 | Open Questions had no proposed answers and did not cover seat rules, request limits, refresh time or when the Booking record is created. | Q01 and Q02 now carry flagged proposals (10 minutes, 8 seats); added Q04 (seat rules), Q05, Q07, Q09. Questions were renumbered: old Q04 is now Q04 (extended), old Q05 is now Q08. |
| 12 | Heading typo 'At tributes', mixed bold in the title, justified narrow table cells. | Corrected; left alignment used. |

### Version 1.1 Review Against the Project Brief

Coverage. The submitted draft already included the four detailed cases, four listed cases, 12 revised stories and all 10 requested table names. This revision corrects gaps in the behavior and aligns the registers. Table and attribute mappings remain Proposed.

UC03. Rechecks sales status and auditorium membership and makes final availability part of the hold action. Keeps the isolated-seat rule in scope (§3.2) and marks its exact semantics TBD.

UC04. An empty catalog and the skip path now lead through the same hold validation as a selection with items. The document distinguishes session staging from saving Booking Combo records.

UC07 and UC08. Public lookup now limits fields and masks personal data in both response and display. Cancellation by code is listed explicitly, with policy rechecked at confirmation.

UC22. Release and payment confirmation are mutually exclusive for the original hold group. The draft defines the seat and checkout outcomes even if payment success arrives late. Grace period and payment reconciliation remain TBD.

Decisions still open. Hold duration and limits, isolated and Couple seats, quote locking, booking creation, expiry grace and reconciliation, lookup retention and QR display, cancellation and refund policy, and layout or scheduling policy.

### Version 1.2 Review Follow Up

UC03 and UC04 now give each exception one source step. Clearing the full seat selection returns the customer to seat selection. Continuing without combos validates the current hold and saves the empty selection in the same flow.

UC07 and UC08 now use the agreed cancellation gates. Closed sales, a started or completed screening, and a checked-in ticket each block cancellation. The exact cutoff and refund terms remain TBD.

US25 now covers the Manager’s assigned-cinema scope across scheduling, check-in, audience lists, bookings and reporting. Booking Session storage and table names remain pending ERD approval.

### Version 1.3 Review Follow Up (UC03 logic check)

UC03 now defines how a session changes or releases a hold (Flow 10b, UC03-AC16) and that a session has one active hold (UC03-Q08, UC03-AC15). Step 7 is now a concrete normalization step. Flow 10a resumes at Step 2 so the showtime status is checked again. A system failure on retry (Flow 8c) does not count towards the hold request limit. Out-of-service seats get the Unavailable status (UC03-AC17, UC03-Q11). UC03-AC11 is split into the seat rule check and UC03-AC11b (maximum seats). The Seat Hold entity stores no price (UC03-Q10).
**REFERENCES**

- Project brief - Web Project: Cinema Ticket Booking System

- Submitted UC03.docx (version 1.0), including the Use Case Register and User Stories

- Alistair Cockburn - Use Case Template / Fully Dressed Use Case

- Object Management Group (OMG) - UML 2.5.1 Specification

- ISO/IEC/IEEE 29148:2018 - Requirements Engineering

- Cucumber - Gherkin Reference

**Note: This is an internal project template based on established Requirements Engineering methods and reference materials. It is not a mandatory template prescribed by any specific ISO standard.**

