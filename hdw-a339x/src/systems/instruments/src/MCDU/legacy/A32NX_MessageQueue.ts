// @ts-strict-ignore
import { TypeIIMessage } from '../messages/NXSystemMessages';
import { ScratchpadDataLink } from './A320_Neo_CDU_Scratchpad';

export class A32NX_MessageQueue {
  private readonly _queue = [];

  constructor(private readonly _fmgc: { fmgcScratchpad: ScratchpadDataLink }) {}

  /**
   * Fmgc messages enter the queue via this void
   */
  addMessage(message: TypeIIMessage) {
    if (message.isResolved(this._fmgc)) {
      this.updateDisplayedMessage();
      return;
    }

    this._addToQueueOrUpdateQueuePosition(message);
    this.updateDisplayedMessage();
  }

  removeMessage(value: string) {
    for (let i = 0; i < this._queue.length; i++) {
      const message = this._queue[i];
      if (message.text === value) {
        message.onClear(this._fmgc);
        this._queue.splice(i, 1);
        if (i === 0) {
          if (this._fmgc.fmgcScratchpad) {
            this._fmgc.fmgcScratchpad.removeMessage(value);
          }
          this.updateDisplayedMessage();
        }
        break;
      }
    }
  }

  resetQueue() {
    this._queue.length = 0;
  }

  updateDisplayedMessage() {
    if (this._queue.length > 0) {
      const message = this._queue[0];
      if (message.isResolved(this._fmgc)) {
        this._queue.splice(0, 1);
        return this.updateDisplayedMessage();
      }

      if (this._fmgc.fmgcScratchpad) {
        this._fmgc.fmgcScratchpad.setMessage(message);
      }
    }
  }

  _addToQueueOrUpdateQueuePosition(message: TypeIIMessage) {
    // Drop obsolete entries before computing priority and applying the five-message limit.
    for (let i = this._queue.length - 1; i >= 0; i--) {
      if (this._queue[i].isResolved(this._fmgc)) {
        this._queue.splice(i, 1);
      }
    }

    const existing = this._queue.findIndex((entry) => entry.text === message.text);
    const pending = existing < 0 ? message : this._queue.splice(existing, 1)[0];

    // FMS2 Thales DSC-22_20-50-20-38. Keep this white advisory behind pending amber
    // messages (including SPD LIM EXCEEDED). Preserve other messages' existing ordering.
    let index = 0;
    if (pending.text === 'EXTEND SPD BRK') {
      for (let i = 0; i < this._queue.length; i++) {
        if (this._queue[i].isAmber) {
          index = i + 1;
        }
      }
    }
    this._queue.splice(index, 0, pending);
    if (this._queue.length > 5) {
      this._queue.pop();
    }
  }
}
