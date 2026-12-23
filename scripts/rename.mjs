// Gives the packed plugin a name people recognise in their Downloads folder.
import fs from "node:fs";
fs.renameSync("dist/com.danferd13.homebattery.streamDeckPlugin", "dist/HomeBatteryCharge.streamDeckPlugin");
