// Browser event delivery replaces AppKit's blocking run loop. The reflected
// entry point still installs a delegate before activating and launching it.
export class HostApplication {
  delegate?:{applicationDidFinishLaunching():void};
  private policy?:'regular';
  setActivationPolicy(policy:'regular'){this.policy=policy}
  run(){
    if(!this.delegate || this.policy!=='regular')throw Error('Incomplete application launch');
    this.delegate.applicationDidFinishLaunching();
  }
}
