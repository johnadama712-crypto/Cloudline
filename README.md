# Cloudline

Cloudline is a responsive weather dashboard with an atmospheric, temperature-tinted sky.

## Run locally

With XAMPP, place the project in `htdocs` and open it through Apache. You can also run PHP's built-in server from this directory:

```powershell
C:\xampp\php\php.exe -S 127.0.0.1:8000 -t .
```

Then visit <http://127.0.0.1:8000>.

## Features

- Live current conditions and 14-day weather data from Open-Meteo
- City search with suggestions and browser location lookup
- City-local date and time, with weather refreshed every 15 minutes
- Hourly and daily forecasts, Celsius/Fahrenheit units, and a temperature-based background tint
- Light and dark themes, with favorites saved in browser storage

The weather and geocoding data are provided by Open-Meteo. No API key is required for this front-end build.
