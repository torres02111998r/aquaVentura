import { useEffect, useState } from "react";
import { EventBus } from "../game/EventBus";

let lastHud = null;

export default function useLevel3Hud() {

    const [hud, setHud] = useState(lastHud);

    useEffect(() => {

        const onHud = (data) => {
            lastHud = data;
            setHud(data);
        };

        const onEnd = () => {
            lastHud = null;
            setHud(null);
        };

        EventBus.on("level3:hud", onHud);
        EventBus.on("level3:hud-end", onEnd);

        setHud(lastHud);

        return () => {
            EventBus.off("level3:hud", onHud);
            EventBus.off("level3:hud-end", onEnd);
        };

    }, []);

    return hud;
}