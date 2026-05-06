import random

# Mock data for regions
REGION_FACTORS = {
    "FL": {"inbound": 1.1, "outbound": 0.7, "name": "Florida (Dead-end market)"},
    "CA": {"inbound": 1.2, "outbound": 1.15, "name": "California (High regulatory cost)"},
    "IL": {"inbound": 1.0, "outbound": 1.05, "name": "Chicago/Midwest (High volume)"},
    "GA": {"inbound": 1.05, "outbound": 1.0, "name": "Atlanta/Southeast (Major hub)"},
    "TX": {"inbound": 1.0, "outbound": 1.1, "name": "Texas (Oil & Construction hub)"},
    "NY": {"inbound": 1.25, "outbound": 0.8, "name": "Northeast (High tolls/congestion)"},
}

BASE_RATES = {
    "Dry Van": 2.10,
    "Reefer": 2.50,
    "Flatbed": 2.70
}

def extract_state(location_string):
    if not location_string or "," not in location_string:
        return None
    parts = location_string.split(",")
    state_part = parts[-1].strip().upper()
    # Simple check for 2-letter state code
    if len(state_part) >= 2:
        return state_part[:2]
    return None

def calculate_market_rate(origin, destination, truck_type):
    base = BASE_RATES.get(truck_type, 2.10)
    
    orig_state = extract_state(origin)
    dest_state = extract_state(destination)
    
    factor = 1.0
    if orig_state in REGION_FACTORS:
        factor *= REGION_FACTORS[orig_state]["outbound"]
    if dest_state in REGION_FACTORS:
        factor *= REGION_FACTORS[dest_state]["inbound"]
        
    return round(base * factor, 2)

def generate_negotiation_advice(load_data, market_rate):
    """
    load_data keys: rate, distance, origin, destination, truck_type, weight, deadhead, fuel_rate
    """
    advice = []
    
    distance = load_data.get("distance")
    if not distance or distance <= 0:
        distance = 1
    current_rpm = load_data.get("rate", 0) / distance
    weight = load_data.get("weight", 0)
    deadhead = load_data.get("deadhead", 0)
    fuel_rate = load_data.get("fuel_rate", 4.20) # Default mock diesel price
    
    # 1. Rate Comparison
    if current_rpm < market_rate - 0.20:
        advice.append(f"🔴 Rate is ${round(market_rate - current_rpm, 2)} below market average for this lane.")
        advice.append(f"💡 Ask for at least ${round((market_rate - current_rpm) * distance, 2)} more to reach market par.")
    elif current_rpm > market_rate + 0.20:
        advice.append(f"🟢 This is a premium rate load! (+${round(current_rpm - market_rate, 2)} over market).")
        advice.append("💡 Lock this in now before other carriers see it.")
    else:
        advice.append("🟡 Rate is currently at fair market value.")

    # 2. Weight Factor
    if weight > 42000:
        advice.append(f"⚖️ Very heavy load ({weight} lbs). Ask for an extra $0.10 - $0.15/mile for increased fuel burn.")
    elif weight > 30000:
        advice.append(f"⚖️ Standard weight load ({weight} lbs).")
    elif weight > 0:
        advice.append(f"⚖️ Light load ({weight} lbs) - good for fuel efficiency.")

    # 3. Area Factor
    orig_state = extract_state(load_data['origin'])
    if orig_state in REGION_FACTORS:
        details = REGION_FACTORS[orig_state]
        if details['outbound'] < 1.0:
            advice.append(f"📍 Origin ({orig_state}) is a difficult market for outbound freight. Mention limited capacity.")
        else:
            advice.append(f"📍 {details['name']} typically has strong demand.")

    # 4. Deadhead Factor
    if deadhead > 50:
        advice.append(f"🚜 High Deadhead ({deadhead} miles). Request a 'Truck Ordered Not Used' (TONU) guarantee and deadhead pay.")
    elif deadhead > 0:
        advice.append(f"🚜 Short deadhead ({deadhead} miles) - excellent positioning.")

    # 5. Fuel Surcharge Advice
    if fuel_rate > 4.0:
        advice.append(f"⛽ Diesel is high (${fuel_rate}/gal). Ensure the rate includes a fuel surcharge of at least $0.55/mile.")

    # 6. Specific Trip Advice
    if distance < 250:
        advice.append("⏱️ Short trip. Negotiate for higher RPM to cover loading/unloading time.")
    elif distance > 1000:
        advice.append("🛣️ Long haul. Check for rest stop availability and appointment flexibility.")

    return {
        "market_rate_per_mile": market_rate,
        "current_rate_per_mile": round(current_rpm, 2),
        "tips": advice
    }
