let map = null;
let routeLayer = null;
let currentRoute = null;
let countdownInterval = null;
let remainingSeconds = 0;
let journeyPaused = false;
let journeyEnded = false;

const $ = id => document.getElementById(id);

function showError(message) {
    const error = $("error");

    if (error) {
        error.textContent = message;
        error.classList.remove("hidden");
    }

    console.error(message);
}

function hideError() {
    const error = $("error");

    if (error) {
        error.textContent = "";
        error.classList.add("hidden");
    }
}

function setText(id, value) {
    const element = $(id);

    if (element) {
        element.textContent = value;
    }
}

async function getLocation(place) {

    const cleanPlace = place.trim();

    if (!cleanPlace) {
        throw new Error("Please enter a location.");
    }

    const url =
        "https://nominatim.openstreetmap.org/search" +
        "?format=jsonv2" +
        "&addressdetails=1" +
        "&limit=10" +
        "&countrycodes=in" +
        "&q=" +
        encodeURIComponent(cleanPlace + ", Tamil Nadu, India");

    const response = await fetch(url, {
        headers: {
            "Accept": "application/json"
        }
    });

    if (!response.ok) {
        throw new Error("Location service unavailable.");
    }

    const data = await response.json();

    if (!Array.isArray(data) || data.length === 0) {
        throw new Error("Location not found: " + cleanPlace);
    }

    const wanted = cleanPlace
        .toLowerCase()
        .replace(/, tamil nadu/gi, "")
        .replace(/, india/gi, "")
        .trim();

    let selected = null;

    for (const item of data) {

        const name =
            (item.name || "")
                .toLowerCase()
                .trim();

        const display =
            (item.display_name || "")
                .toLowerCase();

        const address = item.address || {};

        const city =
            (address.city || "")
                .toLowerCase()
                .trim();

        const town =
            (address.town || "")
                .toLowerCase()
                .trim();

        const municipality =
            (address.municipality || "")
                .toLowerCase()
                .trim();

        const district =
            (address.state_district || "")
                .toLowerCase()
                .trim();

        if (name === wanted) {
            selected = item;
            break;
        }

        if (city === wanted) {
            selected = item;
            break;
        }

        if (town === wanted) {
            selected = item;
            break;
        }

        if (municipality === wanted) {
            selected = item;
            break;
        }

        if (
            display.startsWith(wanted + ",") ||
            display.includes(", " + wanted + ",")
        ) {
            if (!selected) {
                selected = item;
            }
        }

        if (district === wanted && !selected) {
            selected = item;
        }
    }

    if (!selected) {
        selected = data[0];
    }

    const lat = Number(selected.lat);
    const lon = Number(selected.lon);

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        throw new Error("Invalid coordinates for " + cleanPlace);
    }

    console.log(
        "LOCATION:",
        cleanPlace,
        "=>",
        selected.display_name,
        "LAT:",
        lat,
        "LON:",
        lon
    );

    return {
        lat: lat,
        lon: lon,
        name: selected.display_name
    };
}

async function getRoute(from, destination, mode) {

    let profile = "driving";

    if (mode === "bike") {
        profile = "cycling";
    }

    if (mode === "bus") {
        profile = "driving";
    }

    const fromLon = Number(from.lon);
    const fromLat = Number(from.lat);
    const destLon = Number(destination.lon);
    const destLat = Number(destination.lat);

    if (
        !Number.isFinite(fromLon) ||
        !Number.isFinite(fromLat) ||
        !Number.isFinite(destLon) ||
        !Number.isFinite(destLat)
    ) {
        throw new Error("Invalid route coordinates.");
    }

    const url =
        "https://router.project-osrm.org/route/v1/" +
        profile +
        "/" +
        fromLon +
        "," +
        fromLat +
        ";" +
        destLon +
        "," +
        destLat +
        "?overview=full&geometries=geojson&steps=true";

    console.log("ROUTE REQUEST:", url);

    const response = await fetch(url);

    if (!response.ok) {
        throw new Error("Route service unavailable.");
    }

    const data = await response.json();

    if (
        data.code !== "Ok" ||
        !data.routes ||
        data.routes.length === 0
    ) {
        throw new Error("No road route found.");
    }

    const route = data.routes[0];

    console.log("ROUTE START:", from.name);
    console.log("ROUTE END:", destination.name);
    console.log("DISTANCE:", route.distance / 1000, "km");
    console.log("DURATION:", route.duration / 60, "minutes");

    return route;
}

function createMap() {

    const mapElement = $("map");

    if (!mapElement) {
        console.warn("Map element not found.");
        return;
    }

    if (typeof L === "undefined") {
        console.warn("Leaflet is not loaded.");
        return;
    }

    if (map) {
        map.remove();
        map = null;
    }

    map = L.map("map");

    L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            maxZoom: 19,
            attribution:
                "&copy; OpenStreetMap contributors"
        }
    ).addTo(map);

    map.setView(
        [11.0168, 76.9558],
        7
    );
}

function drawRoute(from, destination, route) {

    if (!map || typeof L === "undefined") {
        return;
    }

    if (routeLayer) {
        map.removeLayer(routeLayer);
        routeLayer = null;
    }

    const coordinates =
        route.geometry.coordinates.map(function(point) {
            return [
                point[1],
                point[0]
            ];
        });

    routeLayer = L.polyline(
        coordinates,
        {
            weight: 6
        }
    ).addTo(map);

    const startMarker =
        L.marker([
            from.lat,
            from.lon
        ]).addTo(map);

    startMarker.bindPopup(
        "📍 Start<br>" +
        from.name
    );

    const destinationMarker =
        L.marker([
            destination.lat,
            destination.lon
        ]).addTo(map);

    destinationMarker.bindPopup(
        "🎯 Destination<br>" +
        destination.name
    );

    const group =
        L.featureGroup([
            routeLayer,
            startMarker,
            destinationMarker
        ]);

    map.fitBounds(
        group.getBounds(),
        {
            padding: [30, 30]
        }
    );
}

function formatDuration(seconds) {

    const totalMinutes =
        Math.round(seconds / 60);

    const hours =
        Math.floor(totalMinutes / 60);

    const minutes =
        totalMinutes % 60;

    if (hours > 0) {
        return hours + " hr " +
            minutes + " min";
    }

    return minutes + " min";
}

function formatCountdown(seconds) {

    seconds = Math.max(
        0,
        Math.floor(seconds)
    );

    const hours =
        Math.floor(seconds / 3600);

    const minutes =
        Math.floor((seconds % 3600) / 60);

    const secs =
        seconds % 60;

    return [
        String(hours).padStart(2, "0"),
        String(minutes).padStart(2, "0"),
        String(secs).padStart(2, "0")
    ].join(":");
}

function startCountdown(duration) {

    if (countdownInterval) {
        clearInterval(countdownInterval);
    }

    remainingSeconds =
        Math.max(0, Math.round(duration));

    journeyPaused = false;
    journeyEnded = false;

    setText(
        "countdownTimer",
        formatCountdown(remainingSeconds)
    );

    setText(
        "countdownMessage",
        "Live ETA based on the latest route."
    );

    countdownInterval =
        setInterval(function() {

            if (journeyPaused || journeyEnded) {
                return;
            }

            if (remainingSeconds <= 0) {

                clearInterval(
                    countdownInterval
                );

                countdownInterval = null;

                setText(
                    "countdownTimer",
                    "00:00:00"
                );

                setText(
                    "countdownMessage",
                    "ARRIVED"
                );

                setText(
                    "tripStatus",
                    "🏁 ARRIVED"
                );

                return;
            }

            remainingSeconds--;

            setText(
                "countdownTimer",
                formatCountdown(
                    remainingSeconds
                )
            );

        }, 1000);
}

function calculateEcoScore(mode) {

    if (mode === "bus") {
        return 85;
    }

    if (mode === "bike") {
        return 90;
    }

    return 45;
}

function calculateCost(
    distance,
    mode,
    mileage,
    fuelPrice,
    passengers
) {

    if (mode === "bus") {
        return Math.round(
            distance * 1.5 * passengers
        );
    }

    if (
        mileage > 0 &&
        fuelPrice > 0
    ) {

        return Math.round(
            (distance / mileage) *
            fuelPrice
        );
    }

    if (mode === "bike") {
        return Math.round(
            distance * 1.5
        );
    }

    return Math.round(
        distance * 10
    );
}

function showEcoScore(mode) {

    const score =
        calculateEcoScore(mode);

    setText(
        "ecoScore",
        score + "/100"
    );

    if (score >= 80) {

        setText(
            "ecoInsight",
            "Excellent eco-friendly journey."
        );

    } else if (score >= 60) {

        setText(
            "ecoInsight",
            "Good environmental performance."
        );

    } else {

        setText(
            "ecoInsight",
            "Consider shared or public transport."
        );
    }
}

function showRouteInsight(distance) {

    if (distance > 300) {

        setText(
            "routeInsight",
            "Long-distance route. Plan fuel and rest stops."
        );

    } else if (distance > 100) {

        setText(
            "routeInsight",
            "Medium-distance route. Plan a suitable rest stop."
        );

    } else {

        setText(
            "routeInsight",
            "Short route. Journey planning looks good."
        );
    }
}

function uniquePlaces(places) {

    const seen = new Set();

    return places.filter(function(place) {

        const name =
            (place.tags &&
                (
                    place.tags.name ||
                    place.tags["name:en"]
                )
            ) ||
            "Unnamed place";

        const key =
            name.toLowerCase().trim();

        if (seen.has(key)) {
            return false;
        }

        seen.add(key);

        return true;
    });
}

async function getPlaces(lat, lon) {

    const query = `
[out:json][timeout:25];
(
  nwr(around:15000,${lat},${lon})["amenity"="hospital"];
  nwr(around:15000,${lat},${lon})["amenity"="police"];
  nwr(around:15000,${lat},${lon})["amenity"="fuel"];
  nwr(around:15000,${lat},${lon})["amenity"="restaurant"];
  nwr(around:15000,${lat},${lon})["tourism"="hotel"];
  nwr(around:15000,${lat},${lon})["tourism"="attraction"];
);
out center tags;
`;

    const servers = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter"
    ];

    for (const server of servers) {

        try {

            const response = await fetch(
                server,
                {
                    method: "POST",
                    headers: {
                        "Content-Type":
                            "application/x-www-form-urlencoded"
                    },
                    body:
                        "data=" +
                        encodeURIComponent(query)
                }
            );

            if (!response.ok) {
                continue;
            }

            const data =
                await response.json();

            if (
                data &&
                Array.isArray(data.elements)
            ) {
                return data.elements;
            }

        } catch (error) {

            console.warn(
                "Places server failed:",
                server
            );
        }
    }

    return [];
}

function placeName(place) {

    if (!place.tags) {
        return "Unnamed place";
    }

    return (
        place.tags.name ||
        place.tags["name:en"] ||
        place.tags.operator ||
        "Unnamed place"
    );
}

function placeCoordinates(place) {

    if (
        Number.isFinite(place.lat) &&
        Number.isFinite(place.lon)
    ) {
        return [
            place.lat,
            place.lon
        ];
    }

    if (
        place.center &&
        Number.isFinite(place.center.lat) &&
        Number.isFinite(place.center.lon)
    ) {
        return [
            place.center.lat,
            place.center.lon
        ];
    }

    return null;
}


/* =========================================================
   OPEN LOCATION
   ========================================================= */

function createPlaceCard(
    place,
    icon
) {

    const name =
        placeName(place);

    const coordinates =
        placeCoordinates(place);

    const div =
        document.createElement("div");

    div.className =
        "place-card";

    const title =
        document.createElement("h3");

    title.textContent =
        icon + " " + name;

    const info =
        document.createElement("p");

    info.textContent =
        "Real OpenStreetMap location";

    const link =
        document.createElement("a");

    link.textContent =
        "📍 Open Location";

    link.className =
        "place-link";

    if (coordinates) {

        link.href =
            "https://www.openstreetmap.org/?mlat=" +
            coordinates[0] +
            "&mlon=" +
            coordinates[1] +
            "#map=18/" +
            coordinates[0] +
            "/" +
            coordinates[1];

        /*
         * IMPORTANT:
         * Same tab-la Open aagum.
         * target="_blank" use pannala.
         *
         * OpenStreetMap open aana piragu
         * browser oda normal Back Arrow press panna
         * SmartRoute Guardian-ku thirumbi varum.
         */

        link.target = "_self";

        link.rel =
            "noopener noreferrer";
    }

    div.appendChild(title);
    div.appendChild(info);
    div.appendChild(link);

    return div;
}


function renderPlaces(
    elementId,
    places,
    icon,
    emptyText
) {

    const container =
        $(elementId);

    if (!container) {
        return;
    }

    container.innerHTML = "";

    if (!places.length) {

        const p =
            document.createElement("p");

        p.textContent =
            emptyText;

        container.appendChild(p);

        return;
    }

    places
        .slice(0, 8)
        .forEach(function(place) {

            container.appendChild(
                createPlaceCard(
                    place,
                    icon
                )
            );
        });
}

function processPlaces(elements) {

    const unique =
        uniquePlaces(elements);

    const hospitals =
        unique.filter(function(place) {
            return place.tags &&
                place.tags.amenity === "hospital";
        });

    const police =
        unique.filter(function(place) {
            return place.tags &&
                place.tags.amenity === "police";
        });

    const fuel =
        unique.filter(function(place) {
            return place.tags &&
                place.tags.amenity === "fuel";
        });

    const food =
        unique.filter(function(place) {
            return place.tags &&
                place.tags.amenity === "restaurant";
        });

    const hotels =
        unique.filter(function(place) {
            return place.tags &&
                place.tags.tourism === "hotel";
        });

    const tourist =
        unique.filter(function(place) {
            return place.tags &&
                place.tags.tourism === "attraction";
        });

    renderPlaces(
        "emergencyPlaces",
        hospitals,
        "🚑",
        "No nearby emergency points found."
    );

    renderPlaces(
        "policePlaces",
        police,
        "👮",
        "No nearby police stations found."
    );

    renderPlaces(
        "fuelPlaces",
        fuel,
        "⛽",
        "No nearby fuel stations found."
    );

    renderPlaces(
        "foodPlaces",
        food,
        "🍴",
        "No suitable food places found."
    );

    renderPlaces(
        "hotelPlaces",
        hotels,
        "🏨",
        "No suitable hotels found."
    );

    renderPlaces(
        "touristPlaces",
        tourist,
        "🏛️",
        "No suitable tourist places found."
    );

    renderPlaces(
        "smartStops",
        fuel.slice(0, 8),
        "⭐",
        "No smart stops found."
    );

    setText(
        "emergencyCount",
        hospitals.length
    );

    setText(
        "policeCount",
        police.length
    );

    setText(
        "fuelCount",
        fuel.length
    );

    const safety =
        Math.min(
            100,
            hospitals.length * 3 +
            police.length * 4 +
            fuel.length * 2 +
            40
        );

    setText(
        "safetyScore",
        Math.min(
            100,
            safety
        ) + "/100"
    );

    setText(
        "safetyInsight",
        "Found " +
        hospitals.length +
        " emergency, " +
        police.length +
        " police and " +
        fuel.length +
        " fuel points near the destination."
    );
}

async function loadPlaces(
    destination
) {

    try {

        const places =
            await getPlaces(
                destination.lat,
                destination.lon
            );

        processPlaces(places);

    } catch (error) {

        console.error(
            "Places error:",
            error
        );

        setText(
            "safetyInsight",
            "Live route is available. Nearby place data is temporarily unavailable."
        );

        setText(
            "emergencyCount",
            "0"
        );

        setText(
            "policeCount",
            "0"
        );

        setText(
            "fuelCount",
            "0"
        );

        setText(
            "safetyScore",
            "—"
        );
    }
}

function updateJourneyStatus() {

    const status =
        $("tripStatus");

    if (!status) {
        return;
    }

    if (journeyEnded) {

        status.textContent =
            "🏁 Journey Ended";

        return;
    }

    if (journeyPaused) {

        status.textContent =
            "⏸️ Trip Paused";

        return;
    }

    status.textContent =
        "🟢 Trip Active";
}

function pauseJourney() {

    if (journeyEnded) {
        return;
    }

    journeyPaused =
        !journeyPaused;

    updateJourneyStatus();

    const button =
        $("pauseJourneyBtn");

    if (button) {

        button.textContent =
            journeyPaused
                ? "▶️ RESUME JOURNEY"
                : "⏸️ PAUSE JOURNEY";
    }
}

function endJourney() {

    journeyEnded = true;
    journeyPaused = false;

    if (countdownInterval) {

        clearInterval(
            countdownInterval
        );

        countdownInterval = null;
    }

    setText(
        "countdownMessage",
        "Journey ended."
    );

    setText(
        "tripStatus",
        "🏁 Journey Ended"
    );

    const complete =
        $("journeyComplete");

    if (complete) {
        complete.classList.remove("hidden");
    }

    const message =
        $("completedMessage");

    if (message) {

        message.textContent =
            "Your journey has been safely ended.";
    }
}

function updateVehicleFields() {

    const mode =
        $("travelMode");

    const fields =
        $("vehicleFields");

    if (!mode || !fields) {
        return;
    }

    if (mode.value === "bus") {

        fields.style.display =
            "none";

    } else {

        fields.style.display =
            "block";
    }
}

async function planTrip() {

    hideError();

    const fromInput =
        $("from");

    const destinationInput =
        $("destination");

    const modeInput =
        $("travelMode");

    const passengersInput =
        $("passengers");

    const mileageInput =
        $("mileage");

    const fuelPriceInput =
        $("fuelPrice");

    if (
        !fromInput ||
        !destinationInput ||
        !modeInput
    ) {

        showError(
            "Required input fields are missing."
        );

        return;
    }

    const fromText =
        fromInput.value.trim();

    const destinationText =
        destinationInput.value.trim();

    const mode =
        modeInput.value;

    const passengers =
        Math.max(
            1,
            Number(
                passengersInput
                    ? passengersInput.value
                    : 1
            ) || 1
        );

    const mileage =
        Number(
            mileageInput
                ? mileageInput.value
                : 0
        ) || 0;

    const fuelPrice =
        Number(
            fuelPriceInput
                ? fuelPriceInput.value
                : 0
        ) || 0;

    if (!fromText) {

        showError(
            "Please enter starting location."
        );

        return;
    }

    if (!destinationText) {

        showError(
            "Please enter destination."
        );

        return;
    }

    const loading =
        $("loading");

    const result =
        $("tripResult");

    if (loading) {
        loading.classList.remove("hidden");
    }

    if (result) {
        result.classList.add("hidden");
    }

    journeyEnded = false;
    journeyPaused = false;

    try {

        const from =
            await getLocation(
                fromText
            );

        const destination =
            await getLocation(
                destinationText
            );

        const route =
            await getRoute(
                from,
                destination,
                mode
            );

        currentRoute = route;

        const distance =
            route.distance / 1000;

        const duration =
            route.duration;

        createMap();

        drawRoute(
            from,
            destination,
            route
        );

        setText(
            "distance",
            distance.toFixed(1) +
            " km"
        );

        setText(
            "duration",
            formatDuration(duration)
        );

        setText(
            "passengerResult",
            passengers
        );

        setText(
            "modeResult",
            mode.toUpperCase()
        );

        showEcoScore(mode);

        showRouteInsight(
            distance
        );

        const cost =
            calculateCost(
                distance,
                mode,
                mileage,
                fuelPrice,
                passengers
            );

        setText(
            "savingInsight",
            "₹" + cost
        );

        const expense =
            $("expenseInfo");

        if (expense) {

            expense.innerHTML =
                "<p>Estimated trip cost: ₹" +
                cost +
                "</p>";
        }

        startCountdown(
            duration
        );

        setText(
            "tripStatus",
            "🟢 Trip Active"
        );

        if (result) {
            result.classList.remove("hidden");
        }

        if (loading) {
            loading.classList.add("hidden");
        }

        await loadPlaces(
            destination
        );

        if (map) {

            setTimeout(function() {

                map.invalidateSize();

            }, 300);
        }

    } catch (error) {

        console.error(
            "Trip planning error:",
            error
        );

        if (loading) {
            loading.classList.add("hidden");
        }

        if (result) {
            result.classList.add("hidden");
        }

        showError(
            error.message ||
            "Unable to plan the trip."
        );
    }
}

document.addEventListener(
    "DOMContentLoaded",
    function() {

        const searchBtn =
            $("searchBtn");

        if (searchBtn) {

            searchBtn.addEventListener(
                "click",
                planTrip
            );
        }

        const mode =
            $("travelMode");

        if (mode) {

            mode.addEventListener(
                "change",
                updateVehicleFields
            );
        }

        const pauseButton =
            $("pauseJourneyBtn");

        if (pauseButton) {

            pauseButton.addEventListener(
                "click",
                pauseJourney
            );
        }

        const endButton =
            $("endJourneyBtn");

        if (endButton) {

            endButton.addEventListener(
                "click",
                endJourney
            );
        }

        updateVehicleFields();

        const mapElement =
            $("map");

        if (mapElement) {
            createMap();
        }
    }
);