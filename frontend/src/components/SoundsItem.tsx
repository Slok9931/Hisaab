import { useState } from "react";
import { playSent, setSounds, soundsOn } from "../sounds";
import { SoundIcon } from "./Icons";

/** The switch in a menu for all of Hisaab's sounds. */
export function SoundsItem() {
  const [on, setOn] = useState(soundsOn);
  const toggle = () => {
    setSounds(!on);
    setOn(!on);
    if (!on) setTimeout(playSent, 150); // An example, once the sound system has started.
  };
  return (
    <button role="switch" aria-checked={on} onClick={toggle} data-own-sound>
      <SoundIcon /> Sounds <i className="toggle" aria-hidden="true" />
    </button>
  );
}
