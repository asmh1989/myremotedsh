/**
 * P1-02 system-back routing for the native workspace shell.
 *
 * Index is the @Entry component, so it receives onBackPress(). The native page
 * registers an ordered handler here: overlays/drawer/detail are consumed before
 * the entry falls through to the existing "leave workspace" confirmation.
 */
export class NativeBackController {
  private handler: (() => boolean) | null = null;

  setHandler(handler: (() => boolean) | null): void {
    this.handler = handler;
  }

  handleBack(): boolean {
    if (this.handler === null) {
      return false;
    }
    return this.handler();
  }
}
