# A330-941 EXTEND SPD BRK

## Scope and references

The A339X uses the FlyByWire systems with aircraft-specific overlays. The inherited FMA has a disabled MORE DRAG position and the FMGC has no matching selector. The new selector provides a white advisory on the third FMA line across the vertical and lateral mode columns and a Type II MCDU scratchpad message. It does not command the speedbrakes or change predictions, pitch or thrust.

References use PDF page numbers from the CEB A330 FCOM effective 16 June 2022.

- Page 39 identifies the applicable A330-941 aircraft. DSC-22_20-50-20-38, FMS2 Thales, pages 719, 722 and 728 cover the queue, EXTEND SPD BRK and SPD LIM EXCEEDED.
- Page 4207 describes the managed descent intercept reaching the next altitude constraint. Page 4213 discusses earlier pilot action on steep segments. The separate green autobrake DECEL on pages 1697–1698 and SPEED BRK STILL OUT are unchanged.
- The general MCDU section on page 304 describes last-in-first-out ordering, while the applicable Thales list on page 719 describes first-in-first-out. Both limit the queue to five messages. Amber denotes higher importance than white. The manual gives no explicit example for this pair in both orders. We keep EXTEND SPD BRK behind pending amber messages, including SPD LIM EXCEEDED, while preserving the relative ordering of other messages. This is an interpretation of the color priority.

## Implementation and estimates

The systems copy in scripts/copy_a339x.sh overlays these sources on FlyByWire 85fe7495. Reconcile FmsMessages.ts, A32NX_MessageQueue.ts, FMA.tsx and shared/PFDSimvarPublisher.tsx on pin changes.

- Require DES and FCU ATS FMA discrete bit 16, matching THR IDLE. Headwind 08ace12f also maps this bit to AUTOTHRUST_MODE 12. The selector reads the discrete word directly. Require ready ND and MCDU profiles and finite vertical deviation.
- Compare the managed ND intercept and next applicable descent ceiling in tactical route miles. Require positive deviation. Ignore floors and past fixes. With no forward intercept, require a predicted high miss within 120 seconds and deviation above 250 ft. For unconstrained recovery require the same high deviation, no forward intercept and CAS more than 5 kt above a positive upper margin.
- Check the next descent speed constraint within 120 seconds using VNAV's predicted miss and current CAS above the restriction. For the configured descent limit, require CAS at least 5 kt high and either a forecast crossing at least 5 kt high within 120 seconds or current altitude at or below the limit altitude.
- The lookahead, margins, fallback conditions, white styling and suppression on any positive speedbrake handle position are simulator assumptions. Handle position measures pilot input. A missing intercept may also reflect VNAV hiding a nearby point. No additional debounce is applied.
- Type II message 23 sends once per continuous condition. CLR removes the queue entry independently of the PFD. A falling edge clears both and rearms. The existing BC3 position leaves trim, TCAS and T/D REACHED higher, CHECK SPEED MODE lower. Excessive attitude hides this advisory.

## Validation

Run `node hdw-a339x/src/tests/extend-speed-brake.mjs` from the repository root with Node 24. It exercises the selector, message dispatch and recall, Type II queue and BC3 function with simulated inputs. It does not exercise Coherent delivery, MSFS timing or rendering.

In MSFS 2024, use EDDF to EDDK, CI 20, FL180, ILS 24 via KBO. In flight, select DIR TO KBO and enter /6000 at KBO. With NAV, AP1 and A/THR active, set 2,000 ft on the FCU and establish a high-energy descent. A high prediction alone in OP DES is insufficient.

1. With the speedbrakes stowed, compare OP DES and DES at THR IDLE. Check that the advisory clears on leaving DES, leaving idle or extending the speedbrakes.
2. With the 250 kt limit below 10,000 ft, exceed 260 kt below 9,850 ft in OP DES. Confirm amber SPD LIM EXCEEDED. Engage DES at idle while drag is needed. Verify white on the FMA and amber on the scratchpad. After clearing unrelated messages, CLR should reveal the pending white advisory if still applicable.
3. For the opposite order, establish the white advisory just below 10,000 ft and above 9,850 ft, then cross 9,850 ft above 260 kt. Verify amber replaces white on the scratchpad. Extend the speedbrakes, then clear amber. The withdrawn advisory must stay cleared.

Controlled simulator repositioning covered both orders, independent CLR, recall and rearming on the captain's PFD and left MCDU. Further checks include uninterrupted descents, exact intercept timing, the first officer's PFD and competing FMA messages in flight.
