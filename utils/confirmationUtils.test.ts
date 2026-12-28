import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canDismissConfirmation,
  formatConfirmationError,
  normalizeConfirmationOptions,
  shouldConfirmClearInstruction,
  truncateConfirmationLabel,
} from './confirmationUtils';

describe('confirmationUtils', () => {
  it('normalizes confirmation options and defaults per variant', () => {
    const danger = normalizeConfirmationOptions({
      title: '  Delete item?  ',
      message: '  Permanent deletion  ',
    });
    assert.equal(danger.variant, 'danger');
    assert.equal(danger.title, 'Delete item?');
    assert.equal(danger.message, 'Permanent deletion');
    assert.equal(danger.confirmLabel, 'Delete');
    assert.equal(danger.cancelLabel, 'Cancel');

    const warning = normalizeConfirmationOptions({
      title: 'Reset thread?',
      message: 'Clears current messages',
      variant: 'warning',
    });
    assert.equal(warning.variant, 'warning');
    assert.equal(warning.confirmLabel, 'Confirm');

    const custom = normalizeConfirmationOptions({
      title: '',
      message: '',
      confirmLabel: 'Remove Folder',
      cancelLabel: 'Keep',
      variant: 'primary',
    });
    assert.equal(custom.title, 'Confirm action?');
    assert.equal(custom.message, 'Are you sure you want to continue?');
    assert.equal(custom.confirmLabel, 'Remove Folder');
    assert.equal(custom.cancelLabel, 'Keep');
  });

  it('locks dialog dismissal while async confirmation is running', () => {
    assert.equal(canDismissConfirmation(false), true);
    assert.equal(canDismissConfirmation(true), false);
  });

  it('formats async confirmation errors with sensible fallbacks', () => {
    assert.equal(
      formatConfirmationError(new Error('Permission denied')),
      'Permission denied'
    );
    assert.equal(formatConfirmationError('Network timeout'), 'Network timeout');
    assert.equal(
      formatConfirmationError(new Error('   '), 'Could not delete'),
      'Could not delete'
    );
    assert.equal(formatConfirmationError(null), 'Action failed. Please try again.');
  });

  it('truncates long target labels cleanly with ellipsis', () => {
    assert.equal(truncateConfirmationLabel('Short note', 20), 'Short note');
    assert.equal(truncateConfirmationLabel('   ', 20), '');
    const long = 'A'.repeat(120);
    const truncated = truncateConfirmationLabel(long, 50);
    assert.equal(truncated.length, 50);
    assert.equal(truncated.endsWith('…'), true);
  });

  it('requires confirmation before clearing non-empty instructions only', () => {
    assert.equal(shouldConfirmClearInstruction(''), false);
    assert.equal(shouldConfirmClearInstruction('   \n\t '), false);
    assert.equal(shouldConfirmClearInstruction('Be concise'), true);
  });
});
