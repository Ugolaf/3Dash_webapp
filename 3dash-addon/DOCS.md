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
| Floors, exterior overview, and their models | Config editor (floor bar) |
| Lights, shutters, displays, cameras, climate units, room sensors, staircases, shadow walls, tubes | Config editor |

## Floors and exterior overview

Each floor has its own `.glb` model. In the config editor, the floor bar adds (**+**), uploads a model for (**⬆**), renames (**✎**) or deletes (**×**) a floor. The **⌂** button adds an exterior overview: a model of the whole house, roof and garden on which you place outdoor shutters and lights. On the dashboard, the bar at the top switches between the overview and each floor.

While adding or editing an item, its form slides over the editor sidebar so the whole 3D view stays clickable. Shutters and climate units snap to the wall you click; if they face the wrong way, use the **Rot** slider or **Flip side** in the form.

To drive several lamps from one click, enable **Multi-part** in the light form and add a part per lamp, then size the hitbox to cover them. Separate Home Assistant entities must first be grouped with a *light group* helper.

## Side panel

The side panel stays hidden until you add a card; a floating **Settings** button takes its place. To fold a panel that has cards, drag its edge past the minimum size: it shrinks to a small button that brings it back on click.

### Action buttons

Open **Settings > Edit Grid**, press **Add Card** and pick the **Action** type. The button calls a Home Assistant service when tapped:

- **Start from** fills the card from a preset (open all shutters, close all shutters, perimeter alarm, alarm keypad, all lights off) and picks the matching entities from your Home Assistant. Check the targets before saving: a smart plug that drives a lamp is only included in *All lights off* when its name says so, and you can add or remove any entity.
- **Icon** takes any Home Assistant icon such as `mdi:shield-lock`, with suggestions as you type, or a Lucide name. **Color** tints the button.
- **Service** is *Turn on* by default (scripts, scenes, switches). A plain service like *Turn off* runs in each target's own domain, so one button can switch off `light.*` and `switch.*` entities together; **Other service…** accepts any `domain.service`.
- **Follow entity** shows that entity's state under the title (for example *Armed away*) and lights the button up while it is in one of the **Highlighted when** states.

### Alarm keypad

Set **On tap** to **Open the alarm keypad** (or start from the *Alarm keypad* preset) and pick an `alarm_control_panel` entity. A tap then opens a sheet like the Alarmo card:

- While disarmed, one button per arm mode the panel supports (for Alarmo: *Away* and *Home*). If a door or window blocks arming, the sheet lists the open sensors.
- During the exit or entry delay, a countdown shows the seconds left.
- While armed, a keypad asks for the code whenever Home Assistant requires one, then **Disarm**. Home Assistant checks the code; 3Dash never stores it. A wrong code shakes the keypad.

## SSL / HTTPS

When running behind HTTPS, the add-on automatically uses `wss://` for the WebSocket connection. If you use a self-signed certificate, your browser must trust it for the connection to work.

## Backup and restore

You can export your full configuration (floors, entities, settings, and every floor's 3D model) as a ZIP file from the settings panel. Use this to back up your setup or transfer it to another instance.

## Support

For issues and feature requests, visit the [GitHub repository](https://github.com/ugolaf/3Dash_webapp).
