import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_SCROLL_HEADER_STATE,
  computeScrollHeaderState,
} from './scrollHeaderUtils';

describe('scrollHeaderUtils', () => {
  const baseBox = { scrollHeight: 2000, clientHeight: 700 };

  it('keeps header visible when container does not overflow meaningfully', () => {
    const state = computeScrollHeaderState(
      { hidden: true, anchorScrollTop: 10 },
      { scrollTop: 0, scrollHeight: 712, clientHeight: 700 }
    );
    assert.deepEqual(state, { hidden: false, anchorScrollTop: 0 });
  });

  it('hides header when scrolling up past threshold and reveals when scrolling down', () => {
    let state = computeScrollHeaderState(INITIAL_SCROLL_HEADER_STATE, {
      ...baseBox,
      scrollTop: 1200,
    });
    assert.equal(state.hidden, false);
    assert.equal(state.anchorScrollTop, 1200);

    // Small 4px upward jitter does not flip visibility
    state = computeScrollHeaderState(state, { ...baseBox, scrollTop: 1196 });
    assert.equal(state.hidden, false);

    // Scrolling up >= 12px hides the header
    state = computeScrollHeaderState(state, { ...baseBox, scrollTop: 1180 });
    assert.equal(state.hidden, true);
    assert.equal(state.anchorScrollTop, 1180);

    // Continuing to scroll up keeps it hidden and moves anchor upward
    state = computeScrollHeaderState(state, { ...baseBox, scrollTop: 500 });
    assert.equal(state.hidden, true);
    assert.equal(state.anchorScrollTop, 500);

    // Small 5px downward jitter stays hidden
    state = computeScrollHeaderState(state, { ...baseBox, scrollTop: 505 });
    assert.equal(state.hidden, true);

    // Deliberate downward scroll >= 12px reveals header
    state = computeScrollHeaderState(state, { ...baseBox, scrollTop: 520 });
    assert.equal(state.hidden, false);
    assert.equal(state.anchorScrollTop, 520);
  });

  it('clamps elastic overscroll so top/bottom bounce does not trigger false flips', () => {
    let state = computeScrollHeaderState(INITIAL_SCROLL_HEADER_STATE, {
      ...baseBox,
      scrollTop: 10,
    });
    state = computeScrollHeaderState(state, { ...baseBox, scrollTop: 0 });
    // Now scroll past top (negative elastic bounce) -> clamped to 0, never triggers downward flip
    const hiddenAtTop = { hidden: true, anchorScrollTop: 0 };
    const bouncedTop = computeScrollHeaderState(hiddenAtTop, {
      ...baseBox,
      scrollTop: -28,
    });
    assert.equal(bouncedTop.hidden, true);

    // Bounce past maxScrollTop (1300) does not look like upward scroll back to 1300
    let atBottom = computeScrollHeaderState(INITIAL_SCROLL_HEADER_STATE, {
      ...baseBox,
      scrollTop: 1300,
    });
    atBottom = computeScrollHeaderState(atBottom, {
      ...baseBox,
      scrollTop: 1340,
    });
    atBottom = computeScrollHeaderState(atBottom, {
      ...baseBox,
      scrollTop: 1300,
    });
    assert.equal(atBottom.hidden, false);
  });
});
