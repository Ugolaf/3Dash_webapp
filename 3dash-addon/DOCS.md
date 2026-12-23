# 3Dash -- Documentation

## Getting started

Once the add-on is installed and running, open 3Dash in your browser at:

```
http://<your-ha-ip>:8099
```

Replace `<your-ha-ip>` with the IP address of your Home Assistant machine (e.g. `http://192.168.1.100:8099`).

The onboarding wizard will guide you through the initial setup:

1. Enter your Home Assistant URL and port (default: `8123`).
2. Provide a **long-lived access token** (create one in your HA profile under **Security > Long-lived access tokens**).
3. Set your location (latitude/longitude) for accurate sun positioning.
4. Upload a `.glb` 3D model of your home.

The default port is `8099`. You can change it in **Settings > Add-ons > 3Dash > Configuration**.

## Configuration

All configuration happens in the browser -- no files to edit manually.

| What | Where |
|---|---|
| Home Assistant connection | Onboarding wizard or Settings |
| Location (for sun tracking) | Onboarding wizard or Settings |
| Theme, rendering, camera | Settings modal |
| Alarm entity | Settings > Connection |
| Perimeter arming entities | Settings > Connection |
| Floors, exterior overview, and their models | Config editor (floor bar) |
| Lights, shutters, displays, cameras, climate units, room sensors, perimeter zones and gate paths, staircases, shadow walls, tubes | Config editor |

## Floors and exterior overview

Each floor has its own `.glb` model. In the config editor, the floor bar adds (**+**), uploads a model for (**⬆**), renames (**✎**) or deletes (**×**) a floor. The **⌂** button adds an exterior overview: a model of the whole house, roof and garden on which you place outdoor shutters and lights. On the dashboard, the bar at the top switches between the overview and each floor.

While adding or editing an item, its form slides over the editor sidebar so the whole 3D view stays clickable. Shutters and climate units snap to the wall you click; if they face the wrong way, use the **Rot** slider or **Flip side** in the form.

To drive several lamps from one click, enable **Multi-part** in the light form and add a part per lamp, then size the hitbox to cover them. Separate Home Assistant entities must first be grouped with a *light group* helper.

## Live perimeter

The **Perimeter** tab of the config editor draws what your outdoor detectors watch, usually on the exterior overview:

- **Zones** are sectors on the ground. Click where the detector stands, then set its direction, opening angle (360° for a full circle, like a 360° camera) and range. Bind a `binary_sensor` (motion, person…): the zone pulses while it is on. Pick a camera to open its feed when the zone is tapped. Like a real detector, a zone stops at the first wall in each direction (house, boundary walls, pillars), cut at about 1 m above its ground, so low hedges and tables don't block it.
- **Doorbells** are zones bound to an `event` entity (for example a Ring `event.*_ding`). Each new ring makes the zone pulse for 30 s and shows a banner on the dashboard with **View live**, whichever floor is on screen. The banner never covers the alarm keypad and disappears after a minute. Rings older than a minute (replayed after a reconnect) are ignored.
- **Gate paths** are drawn while a `timer` runs, with its countdown floating above. Press **Click to Add Points**, click the ground from the gate to the door (one click per bend; Ctrl+Z removes the last point), then **Done Tracing**.

In **Settings > Connection > Perimeter**, list the entities that arm the zones, for example `input_boolean.perimeter_alarm, alarm_control_panel.alarmo`. Zones are grey while everything is disarmed (light blue on detection), orange when any of them is `on` or armed (including the exit and entry delays), and red, pulsing fast, on detection while armed.

## Side panel

The side panel stays hidden until you add a card; a floating **Settings** button takes its place. To fold a panel that has cards, drag its edge past the minimum size: it shrinks to a small button that brings it back on click.

### Spaces between cards

Cards are always pulled up, so to leave room between them add a **Space** card (**Add Card**, type **Space**):

- With **Fill the remaining height** (default), it takes all the free height of the panel and pushes the cards below it to the bottom, on every screen size. Move it just above the cards you want at the bottom (for example the alarm simulations).
- Without it, it is a fixed gap: set its width and height in cells, then move it where you want the space.

Spaces are invisible on the dashboard and shown as dashed boxes while editing the grid.

### Arrange the side panel

Open **Settings > Edit Grid**, then tap a card to select it. The bar under the grid acts on the selected card:

- the arrows move it one step, swapping it with the card it meets;
- **Width** and **Height** resize it one cell at a time;
- the pencil opens its settings; the bin deletes it, and **Undo** brings it back right after.

You can also drag the selected card, or pull its bottom-right corner to resize it. On a touch screen, swiping over the other cards scrolls the panel. Cards never run their action while you edit; press **Done** to go back to the dashboard.

### Action buttons

Open **Settings > Edit Grid**, press **Add Card** and pick the **Action** type. The button calls a Home Assistant service when tapped:

- **Start from** fills the card from a preset (open all shutters, close all shutters, perimeter alarm, alarm keypad, call someone, simulate perimeter alarm, simulate alarm, all lights off) and picks the matching entities from your Home Assistant. Check the targets before saving: a smart plug that drives a lamp is only included in *All lights off* when its name says so, and you can add or remove any entity.
- **Icon** takes any Home Assistant icon such as `mdi:shield-lock`, with suggestions as you type, or a Lucide name. **Color** tints the button.
- **Service** is *Turn on* by default (scripts, scenes, switches). A plain service like *Turn off* runs in each target's own domain, so one button can switch off `light.*` and `switch.*` entities together; **Other service…** accepts any `domain.service`.
- **Follow entity** shows that entity's state under the title (for example *Armed away*) and lights the button up while it is in one of the **Highlighted when** states.

### Alarm keypad

Set **On tap** to **Open the alarm keypad** (or start from the *Alarm keypad* preset) and pick an `alarm_control_panel` entity. A tap then opens a sheet like the Alarmo card:

- While disarmed, one button per arm mode the panel supports (for Alarmo: *Away* and *Home*). If a door or window blocks arming, the sheet lists the open sensors.
- During the exit or entry delay, a countdown shows the seconds left.
- While armed, a keypad asks for the code whenever Home Assistant requires one, then **Disarm**. Home Assistant checks the code; 3Dash never stores it. A wrong code shakes the keypad.

### Call someone

Set **On tap** to **Choose who to call** (or start from the *Call someone* preset) to turn a wall tablet into a simple phone for children. A tap opens a sheet with one big button per person; touching one runs the script that calls them. 3Dash does not carry the call itself: the scripts rely on the phone system of your Home Assistant, for example VoIP Stack.

- **People**: a name, the script that calls them, and optionally their `person` entity. The button then shows the photo set in Home Assistant (**Settings > People**), or a phone without one. The preset proposes every script named *Call …* or *Appeler …*.
- **Follow entity** should be the call state of the tablet. Home Assistant accepts a call script even when the call then fails, so the sheet waits up to 8 seconds for one of the **Call started when** states before it closes, and offers to try again otherwise. With VoIP Stack, use `in_call`: `calling` also appears when the microphone is blocked.
- The sheet is in French on a French device, in English otherwise.

### PIN-protected buttons

Tick **Ask for the PIN before running** (under *Protection*) so that any press of the button (tap, double or long press) first asks for the side panel PIN. One PIN is shared by every protected button; set it, or change it, in the editor of any protected button (4 to 12 digits). 3Dash keeps only a salted hash of it. It prevents accidental taps on a wall tablet; it is not a lock, since the browser already holds your Home Assistant token.

Two presets come protected:

- **Simulate perimeter alarm** runs your perimeter reaction script for real (for example `script.alarme_peripherique_declenchee`) with `zone: Simulation` and `source: 3Dash`: shutters close, outdoor lights flash and the phone alerts go out.
- **Simulate alarm** calls `alarm_control_panel.alarm_trigger` on your Alarmo panel. Alarmo goes straight to *triggered*, even when disarmed: the siren sounds and every alarm reaction runs. Disarm it with your Alarmo code from the alarm keypad button.

**Service data (JSON, optional)** adds service data to an action, such as script `variables`.

## Weather and camera

With weather enabled (Settings), the scene shows the current Open-Meteo conditions at your location: rain streaks with ripples on the ground, snow, lightning flashes during thunderstorms, and rain or snow tilted by the real wind (its direction follows the house north offset). On floor plans, which have no roof, it only rains around the house. The debug panel (`d`) can force rain, a thunderstorm, snow and wind to preview them.

The camera cannot tilt below the horizon or be dragged under the ground, so a stray swipe on a tablet no longer ends up beneath the house.

## SSL / HTTPS

When running behind HTTPS, the add-on automatically uses `wss://` for the WebSocket connection. If you use a self-signed certificate, your browser must trust it for the connection to work.

## Phones and several devices

3Dash keeps its configuration and 3D models in each browser, so every device (and every app: Safari and the Home Assistant app count as two) has to be set up once, for instance with **Import Backup**.

On an iPhone, when 3Dash is embedded in Home Assistant, both must be on the same domain (for example `ha.example.com` and `3dash.example.com`). If the Home Assistant app opens a local address such as `http://192.168.1.10:8123`, iOS erases the storage of the embedded page each time the app restarts and 3Dash shows its welcome screen again.

**Settings > Infos** shows the version a device is running; the welcome screen shows it at the top left. A device picks up a new version when 3Dash comes back to the foreground.

## Backup and restore

You can export your full configuration (floors, entities, settings, and every floor's 3D model) as a ZIP file from the settings panel. Use this to back up your setup or transfer it to another instance.

## Support

For issues and feature requests, visit the [GitHub repository](https://github.com/ugolaf/3Dash_webapp).
