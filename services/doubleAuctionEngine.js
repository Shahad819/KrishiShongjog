/**
 * Pure, deterministic Module 2 Engine:
 * 1. Collar boundary calculation (P_ref, F_max, B_min)
 * 2. Farmer listing auto-routing (WHOLESALE vs RETAIL vs SPLIT) & collar validation
 * 3. Buyer order lot enforcement (MOQ / retail cap) & collar validation
 * 4. Hub/Route feasibility (Direct Hub Pickup + Inter-Hub Origin -> Destination corridors)
 * 5. Constrained double-auction clearing with Uniform Clearing Price (P*) & full auditability
 */

function round2(val) {
  return Number(Number(val).toFixed(2));
}

function round3(val) {
  return Number(Number(val).toFixed(3));
}

/**
 * Computes F_max and B_min from P_ref and alpha/beta buffers unless explicitly overridden.
 */
function computeCollarBounds({ p_ref_bdt, alpha_pct = 10, beta_pct = 10, f_max_bdt = null, b_min_bdt = null }) {
  const pRef = Number(p_ref_bdt);
  if (!Number.isFinite(pRef) || pRef <= 0) {
    throw new Error('p_ref_bdt must be a positive number.');
  }
  const alpha = Number(alpha_pct ?? 10);
  const beta = Number(beta_pct ?? 10);

  const computedFMax = f_max_bdt != null ? round2(f_max_bdt) : round2(pRef * (1 + alpha / 100));
  const computedBMin = b_min_bdt != null ? round2(b_min_bdt) : round2(pRef * (1 - beta / 100));

  if (computedBMin > computedFMax) {
    throw new Error(`Invalid collar bounds: B_min (${computedBMin}) cannot exceed F_max (${computedFMax}).`);
  }

  return {
    p_ref_bdt: round2(pRef),
    alpha_pct: alpha,
    beta_pct: beta,
    f_max_bdt: computedFMax,
    b_min_bdt: computedBMin,
  };
}

/**
 * Validates farmer asking floor against F_max and auto-routes quantity Q
 * to WHOLESALE, RETAIL, or SPLIT pools.
 */
function routeAndValidateFarmerOffer(offer, config) {
  const qty = Number(offer.quantity_kg);
  const floorPrice = Number(offer.asking_price_bdt);

  if (!config) {
    return {
      valid: false,
      market_channel: 'REJECTED',
      wholesale_qty_kg: 0,
      retail_qty_kg: 0,
      auction_status: 'REJECTED_COLLAR',
      reason_code: 'CONFIG_NOT_FOUND',
      explanation: 'No active market collar configuration found for this crop/grade.',
    };
  }

  if (!Number.isFinite(qty) || qty <= 0) {
    return {
      valid: false,
      market_channel: 'REJECTED',
      wholesale_qty_kg: 0,
      retail_qty_kg: 0,
      auction_status: 'REJECTED_COLLAR',
      reason_code: 'INVALID_OFFER_QUANTITY',
      explanation: `Submitted quantity (${offer.quantity_kg} kg) must be strictly positive.`,
    };
  }

  if (floorPrice > Number(config.f_max_bdt)) {
    return {
      valid: false,
      market_channel: 'REJECTED',
      wholesale_qty_kg: 0,
      retail_qty_kg: 0,
      auction_status: 'REJECTED_COLLAR',
      reason_code: 'COLLAR_FARMER_ABOVE_FMAX',
      explanation: `Rejected: Farmer offer floor ৳${floorPrice}/kg exceeds configured ceiling F_max ৳${config.f_max_bdt}/kg (P_ref ৳${config.p_ref_bdt}/kg).`,
    };
  }

  const threshold = Number(config.wholesale_threshold_kg);

  if (qty < threshold) {
    return {
      valid: true,
      market_channel: 'RETAIL',
      wholesale_qty_kg: 0,
      retail_qty_kg: round3(qty),
      auction_status: 'RETAIL_POOL',
      reason_code: 'ROUTED_RETAIL_BELOW_THRESHOLD',
      explanation: `Routed ${qty} kg to RETAIL storefront pool because quantity is below wholesale threshold (${threshold} kg) and floor ৳${floorPrice}/kg <= F_max ৳${config.f_max_bdt}/kg.`,
    };
  }

  if (config.allow_split_routing && Number(config.retail_split_ratio_pct) > 0) {
    let retailAlloc = Math.floor(qty * (Number(config.retail_split_ratio_pct) / 100));
    if (config.retail_max_cap_kg != null) {
      retailAlloc = Math.min(retailAlloc, Number(config.retail_max_cap_kg));
    }
    const wholesaleAlloc = round3(qty - retailAlloc);

    if (retailAlloc > 0 && wholesaleAlloc >= threshold) {
      return {
        valid: true,
        market_channel: 'SPLIT',
        wholesale_qty_kg: wholesaleAlloc,
        retail_qty_kg: round3(retailAlloc),
        auction_status: 'PENDING',
        reason_code: 'ROUTED_SPLIT_WHOLESALE_RETAIL',
        explanation: `Split-routed ${qty} kg: ${wholesaleAlloc} kg to WHOLESALE auction pool and ${retailAlloc} kg to RETAIL storefront (floor ৳${floorPrice}/kg <= F_max ৳${config.f_max_bdt}/kg).`,
      };
    }
  }

  return {
    valid: true,
    market_channel: 'WHOLESALE',
    wholesale_qty_kg: round3(qty),
    retail_qty_kg: 0,
    auction_status: 'PENDING',
    reason_code: 'ROUTED_WHOLESALE_BULK_POOL',
    explanation: `Routed ${qty} kg to WHOLESALE double-auction pool (qty >= ${threshold} kg and floor ৳${floorPrice}/kg <= F_max ৳${config.f_max_bdt}/kg).`,
  };
}

/**
 * Validates buyer bid ceiling against B_min and enforces WHOLESALE MOQ vs RETAIL quantity caps.
 */
function validateBuyerOrder(order, config) {
  const qty = Number(order.quantity_kg);
  const bidPrice = Number(order.bid_price_bdt);
  const orderType = order.order_type;

  if (!config) {
    return {
      valid: false,
      status: 'REJECTED_COLLAR',
      reason_code: 'CONFIG_NOT_FOUND',
      explanation: 'No active market collar configuration found for this crop/grade.',
    };
  }

  if (!Number.isFinite(qty) || qty <= 0) {
    return {
      valid: false,
      status: 'REJECTED_LOT',
      reason_code: 'INVALID_ORDER_QUANTITY',
      explanation: `Order quantity (${order.quantity_kg} kg) must be strictly positive.`,
    };
  }

  if (bidPrice < Number(config.b_min_bdt)) {
    return {
      valid: false,
      status: 'REJECTED_COLLAR',
      reason_code: 'COLLAR_BUYER_BELOW_BMIN',
      explanation: `Rejected: Buyer bid ceiling ৳${bidPrice}/kg is below configured floor B_min ৳${config.b_min_bdt}/kg (P_ref ৳${config.p_ref_bdt}/kg).`,
    };
  }

  const threshold = Number(config.wholesale_threshold_kg);

  if (orderType === 'WHOLESALE') {
    if (qty < threshold) {
      return {
        valid: false,
        status: 'REJECTED_LOT',
        reason_code: 'LOT_WHOLESALE_BELOW_MOQ',
        explanation: `Rejected: Wholesale bid quantity ${qty} kg is below minimum bulk lot threshold (${threshold} kg).`,
      };
    }

    return {
      valid: true,
      status: 'VALIDATED',
      reason_code: 'VALID_WHOLESALE_BID',
      explanation: `Validated wholesale bid for ${qty} kg at ceiling ৳${bidPrice}/kg (>= MOQ ${threshold} kg and >= B_min ৳${config.b_min_bdt}/kg).`,
    };
  }

  if (orderType === 'RETAIL') {
    if (qty >= threshold) {
      return {
        valid: false,
        status: 'REJECTED_LOT',
        reason_code: 'LOT_RETAIL_ABOVE_WHOLESALE_THRESHOLD',
        explanation: `Rejected: Retail order quantity ${qty} kg must be strictly less than wholesale threshold (${threshold} kg).`,
      };
    }

    if (config.retail_max_cap_kg != null && qty > Number(config.retail_max_cap_kg)) {
      return {
        valid: false,
        status: 'REJECTED_LOT',
        reason_code: 'LOT_RETAIL_EXCEEDS_CAP',
        explanation: `Rejected: Retail order quantity ${qty} kg exceeds maximum retail order cap (${config.retail_max_cap_kg} kg).`,
      };
    }

    return {
      valid: true,
      status: 'RETAIL_ACCEPTED',
      reason_code: 'VALID_RETAIL_ORDER',
      explanation: `Accepted retail order for ${qty} kg at ceiling ৳${bidPrice}/kg (within retail bounds and >= B_min ৳${config.b_min_bdt}/kg).`,
    };
  }

  return {
    valid: false,
    status: 'REJECTED_LOT',
    reason_code: 'INVALID_ORDER_TYPE',
    explanation: `Unsupported order type "${orderType}". Expected WHOLESALE or RETAIL.`,
  };
}

/**
 * Checks whether an origin hub (farmer drop-off) can supply a destination hub (buyer pickup).
 */
function isHubRouteFeasible(originHubId, destinationHubId, preferredOriginHubId = null, routePolicy = null) {
  if (preferredOriginHubId && String(preferredOriginHubId) !== String(originHubId)) {
    return {
      feasible: false,
      route_type: 'ORIGIN_FILTERED_OUT',
      reason_code: 'ROUTE_ORIGIN_MISMATCH',
    };
  }

  if (String(originHubId) === String(destinationHubId)) {
    return {
      feasible: true,
      route_type: 'DIRECT_HUB_PICKUP',
      reason_code: 'ROUTE_DIRECT_SAME_HUB',
    };
  }

  if (routePolicy && routePolicy.allow_inter_hub === false) {
    return {
      feasible: false,
      route_type: 'INTER_HUB_DISABLED',
      reason_code: 'ROUTE_INTER_HUB_DISABLED',
    };
  }

  if (routePolicy && Array.isArray(routePolicy.feasible_corridors)) {
    const key = `${originHubId}->${destinationHubId}`;
    if (!routePolicy.feasible_corridors.includes(key)) {
      return {
        feasible: false,
        route_type: 'CORRIDOR_UNAVAILABLE',
        reason_code: 'ROUTE_CORRIDOR_UNAVAILABLE',
      };
    }
  }

  return {
    feasible: true,
    route_type: 'INTER_HUB_TRANSFER',
    reason_code: 'ROUTE_INTER_HUB_FEASIBLE',
  };
}

/**
 * Resolves the Uniform Clearing Price P* within [highestMatchedFloor, lowestMatchedCeiling].
 */
function computeUniformClearingPrice(highestMatchedFloor, lowestMatchedCeiling, rule = 'MIDPOINT') {
  if (highestMatchedFloor > lowestMatchedCeiling) {
    throw new Error(
      `Invariant violation: highestMatchedFloor (${highestMatchedFloor}) > lowestMatchedCeiling (${lowestMatchedCeiling}).`
    );
  }
  if (rule === 'FARMER_FAVOR') return round2(lowestMatchedCeiling);
  if (rule === 'BUYER_FAVOR') return round2(highestMatchedFloor);
  return round2((highestMatchedFloor + lowestMatchedCeiling) / 2);
}

/**
 * Helper to look up the best matching collar config (specific crop+grade first, then crop+ALL).
 */
function resolveConfig(configsMap, cropId, grade) {
  return configsMap.get(`${cropId}_${grade}`) || configsMap.get(`${cropId}_ALL`) || null;
}

/**
 * Runs a full batch clearing cycle across compatibility groups (crop + grade + delivery_window)
 * with Origin Hub -> Destination Hub route feasibility and Destination Hub receiving capacity.
 */
function runDoubleAuctionBatch({
  batchId = 'AUC-SIM',
  deliveryWindow = 'WINDOW-2026-W1',
  offers = [],
  bids = [],
  configsMap,
  clearingRuleOverride = null,
  routePolicy = null,
}) {
  const allOutcomes = [];
  const groups = new Map();

  // Shared remaining receiving capacity per destination hub across the entire batch
  const destHubRemainingCap = new Map();
  const destHubInitialCap = new Map();

  const registerHubCap = (hubId, cap) => {
    if (!hubId || destHubRemainingCap.has(hubId)) return;
    const numericCap = typeof cap === 'number' && Number.isFinite(cap) ? Math.max(0, round3(cap)) : Infinity;
    destHubRemainingCap.set(hubId, numericCap);
    destHubInitialCap.set(hubId, typeof cap === 'number' && Number.isFinite(cap) ? cap : null);
  };

  const ensureGroup = (item) => {
    const groupKey = `${item.crop_id}::${item.grade}::${item.delivery_window}`;
    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        groupKey,
        meta: {
          batch_id: batchId,
          crop_id: item.crop_id,
          crop_name: item.crop_name,
          grade: item.grade,
          delivery_window: item.delivery_window,
        },
        config: resolveConfig(configsMap, item.crop_id, item.grade),
        offers: [],
        bids: [],
      });
    }
    return groups.get(groupKey);
  };

  // 1. Gatekeep & group farmer offers (offer.hub_id = Origin / Drop-off Hub)
  for (const offer of offers) {
    registerHubCap(offer.hub_id, offer.hub_capacity_kg);
    const cfg = resolveConfig(configsMap, offer.crop_id, offer.grade);
    const routing = routeAndValidateFarmerOffer(offer, cfg);

    if (!routing.valid) {
      allOutcomes.push({
        entity_type: 'FARMER_OFFER',
        ref_id: offer.listing_id,
        party_name: offer.farmer_name,
        pool_key: `${offer.crop_id}::${offer.grade}::${offer.delivery_window}::${offer.hub_id}`,
        requested_kg: round3(offer.quantity_kg),
        filled_kg: 0,
        unfilled_kg: round3(offer.quantity_kg),
        limit_price_bdt: round2(offer.asking_price_bdt),
        clearing_price_bdt: null,
        outcome_status: 'REJECTED',
        reason_code: routing.reason_code,
        explanation: routing.explanation,
      });
      continue;
    }

    const wholesaleEligibleKg =
      offer.wholesale_available_kg != null
        ? round3(offer.wholesale_available_kg)
        : routing.wholesale_qty_kg;

    if (wholesaleEligibleKg <= 0) {
      allOutcomes.push({
        entity_type: 'FARMER_OFFER',
        ref_id: offer.listing_id,
        party_name: offer.farmer_name,
        pool_key: `${offer.crop_id}::${offer.grade}::${offer.delivery_window}::${offer.hub_id}`,
        requested_kg: round3(offer.quantity_kg),
        filled_kg: 0,
        unfilled_kg: round3(offer.quantity_kg),
        limit_price_bdt: round2(offer.asking_price_bdt),
        clearing_price_bdt: null,
        outcome_status: 'RETAIL_ROUTED',
        reason_code: routing.reason_code,
        explanation: routing.explanation,
      });
      continue;
    }

    const group = ensureGroup(offer);
    group.offers.push({
      ...offer,
      requested_kg: round3(wholesaleEligibleKg),
      remaining_kg: round3(wholesaleEligibleKg),
      filled_kg: 0,
      corridor_prices: [],
    });
  }

  // 2. Gatekeep & group buyer bids (bid.hub_id = Destination / Receiving Hub)
  for (const bid of bids) {
    registerHubCap(bid.hub_id, bid.hub_capacity_kg);
    const cfg = resolveConfig(configsMap, bid.crop_id, bid.grade);
    const validation = validateBuyerOrder(bid, cfg);

    if (!validation.valid) {
      allOutcomes.push({
        entity_type: 'BUYER_BID',
        ref_id: bid.order_id,
        party_name: bid.buyer_name,
        pool_key: `${bid.crop_id}::${bid.grade}::${bid.delivery_window}::${bid.hub_id}`,
        requested_kg: round3(bid.quantity_kg),
        filled_kg: 0,
        unfilled_kg: round3(bid.quantity_kg),
        limit_price_bdt: round2(bid.bid_price_bdt),
        clearing_price_bdt: null,
        outcome_status: 'REJECTED',
        reason_code: validation.reason_code,
        explanation: validation.explanation,
      });
      continue;
    }

    if (bid.order_type === 'RETAIL') {
      allOutcomes.push({
        entity_type: 'BUYER_BID',
        ref_id: bid.order_id,
        party_name: bid.buyer_name,
        pool_key: `${bid.crop_id}::${bid.grade}::${bid.delivery_window}::${bid.hub_id}`,
        requested_kg: round3(bid.quantity_kg),
        filled_kg: 0,
        unfilled_kg: round3(bid.quantity_kg),
        limit_price_bdt: round2(bid.bid_price_bdt),
        clearing_price_bdt: null,
        outcome_status: 'RETAIL_ACCEPTED',
        reason_code: validation.reason_code,
        explanation: validation.explanation,
      });
      continue;
    }

    const group = ensureGroup(bid);
    const reqKg = round3(bid.remaining_kg ?? bid.quantity_kg);
    group.bids.push({
      ...bid,
      requested_kg: reqKg,
      remaining_kg: reqKg,
      filled_kg: 0,
      corridor_prices: [],
    });
  }

  // 3. Match compatible orders across (crop, grade, delivery_window) with route feasibility & destination hub capacity
  const poolSummaries = [];
  const allTrades = [];

  for (const group of groups.values()) {
    const cfg = group.config;
    const clearingRule = clearingRuleOverride || cfg.clearing_rule || 'MIDPOINT';
    const enforceHubCapacity = cfg.enforce_hub_capacity !== false;

    const offerStates = [...group.offers].sort((a, b) => {
      if (a.asking_price_bdt !== b.asking_price_bdt) return a.asking_price_bdt - b.asking_price_bdt;
      const tA = new Date(a.createdAt || 0).getTime();
      const tB = new Date(b.createdAt || 0).getTime();
      if (tA !== tB) return tA - tB;
      return String(a.listing_id).localeCompare(String(b.listing_id));
    });

    const bidStates = [...group.bids].sort((a, b) => {
      if (b.bid_price_bdt !== a.bid_price_bdt) return b.bid_price_bdt - a.bid_price_bdt;
      const tA = new Date(a.createdAt || 0).getTime();
      const tB = new Date(b.createdAt || 0).getTime();
      if (tA !== tB) return tA - tB;
      return String(a.order_id).localeCompare(String(b.order_id));
    });

    // Group tentative matches by Origin Hub -> Destination Hub corridor so each corridor gets a single Uniform P*
    const corridorMatches = new Map();

    for (const bid of bidStates) {
      if (bid.remaining_kg <= 0) continue;

      for (const offer of offerStates) {
        if (bid.remaining_kg <= 0) break;
        if (offer.remaining_kg <= 0) continue;

        // Offers are sorted by asking_price ASC: once floor > buyer ceiling, no later offer can match this bid
        if (bid.bid_price_bdt < offer.asking_price_bdt) break;

        // Check Origin Hub -> Destination Hub route feasibility
        const routeCheck = isHubRouteFeasible(
          offer.hub_id,
          bid.hub_id,
          bid.preferred_origin_hub_id || null,
          routePolicy
        );
        if (!routeCheck.feasible) continue;

        // Check Destination Hub receiving capacity
        const destCap = enforceHubCapacity
          ? (destHubRemainingCap.get(bid.hub_id) ?? Infinity)
          : Infinity;
        if (destCap <= 0) break;

        const matchedKg = round3(Math.min(offer.remaining_kg, bid.remaining_kg, destCap));
        if (matchedKg <= 0) continue;

        offer.remaining_kg = round3(offer.remaining_kg - matchedKg);
        offer.filled_kg = round3(offer.filled_kg + matchedKg);

        bid.remaining_kg = round3(bid.remaining_kg - matchedKg);
        bid.filled_kg = round3(bid.filled_kg + matchedKg);

        if (enforceHubCapacity && Number.isFinite(destCap)) {
          destHubRemainingCap.set(bid.hub_id, round3(destCap - matchedKg));
        }

        const corridorKey = `${group.groupKey}::${offer.hub_id}->${bid.hub_id}`;
        if (!corridorMatches.has(corridorKey)) {
          corridorMatches.set(corridorKey, {
            corridorKey,
            origin_hub_id: offer.hub_id,
            origin_hub_name: offer.hub_name,
            destination_hub_id: bid.hub_id,
            destination_hub_name: bid.hub_name,
            destination_hub_address: bid.hub_address || '',
            route_type: routeCheck.route_type,
            tentative: [],
          });
        }
        corridorMatches.get(corridorKey).tentative.push({ offer, bid, matchedKg });
      }
    }

    // Finalize Uniform Clearing Price (P*) per cleared corridor
    for (const corridor of corridorMatches.values()) {
      const highestMatchedFloor = Math.max(...corridor.tentative.map((t) => Number(t.offer.asking_price_bdt)));
      const lowestMatchedCeiling = Math.min(...corridor.tentative.map((t) => Number(t.bid.bid_price_bdt)));
      const clearingPriceBdt = computeUniformClearingPrice(
        highestMatchedFloor,
        lowestMatchedCeiling,
        clearingRule
      );

      let corridorVolume = 0;

      corridor.tentative.forEach((t) => {
        if (
          t.bid.bid_price_bdt < t.offer.asking_price_bdt ||
          clearingPriceBdt < t.offer.asking_price_bdt ||
          clearingPriceBdt > t.bid.bid_price_bdt
        ) {
          throw new Error(`Invalid settlement detected in corridor ${corridor.corridorKey}.`);
        }

        t.offer.corridor_prices.push(clearingPriceBdt);
        t.bid.corridor_prices.push(clearingPriceBdt);
        corridorVolume = round3(corridorVolume + t.matchedKg);

        const tradeNumber = allTrades.length + 1;
        allTrades.push({
          trade_id: `${batchId}-T${String(tradeNumber).padStart(3, '0')}-${group.meta.crop_code || group.meta.crop_id}-${group.meta.grade}`,
          pool_key: corridor.corridorKey,
          crop_name: group.meta.crop_name,
          grade: group.meta.grade,
          delivery_window: group.meta.delivery_window,
          origin_hub_name: corridor.origin_hub_name,
          destination_hub_name: corridor.destination_hub_name,
          destination_hub_address: corridor.destination_hub_address,
          route_type: corridor.route_type,
          listing_id: t.offer.listing_id,
          farmer_name: t.offer.farmer_name,
          farmer_floor_bdt: round2(t.offer.asking_price_bdt),
          order_id: t.bid.order_id,
          buyer_name: t.bid.buyer_name,
          buyer_ceiling_bdt: round2(t.bid.bid_price_bdt),
          matched_kg: t.matchedKg,
          clearing_price_bdt: clearingPriceBdt,
          total_value_bdt: round2(t.matchedKg * clearingPriceBdt),
          is_partial_offer: t.offer.remaining_kg > 0,
          is_partial_bid: t.bid.remaining_kg > 0,
          explanation: `Matched ${t.matchedKg} kg (${corridor.origin_hub_name} -> ${corridor.destination_hub_name}, ${corridor.route_type}) at Uniform Clearing Price P* = ৳${clearingPriceBdt}/kg.`,
        });
      });

      poolSummaries.push({
        pool_key: corridor.corridorKey,
        crop_id: group.meta.crop_id,
        crop_name: group.meta.crop_name,
        grade: group.meta.grade,
        delivery_window: group.meta.delivery_window,
        origin_hub_id: corridor.origin_hub_id,
        origin_hub_name: corridor.origin_hub_name,
        destination_hub_id: corridor.destination_hub_id,
        destination_hub_name: corridor.destination_hub_name,
        route_type: corridor.route_type,
        hub_capacity_kg: destHubInitialCap.get(corridor.destination_hub_id) ?? null,
        p_ref_bdt: cfg.p_ref_bdt,
        f_max_bdt: cfg.f_max_bdt,
        b_min_bdt: cfg.b_min_bdt,
        wholesale_threshold_kg: cfg.wholesale_threshold_kg,
        clearing_rule: clearingRule,
        clearing_price_bdt: clearingPriceBdt,
        cleared_volume_kg: corridorVolume,
        matched_pairs_count: corridor.tentative.length,
        status: 'CLEARED',
        reason_code: 'POOL_CLEARED_UNIFORM_PRICE',
        explanation: `Cleared ${corridorVolume} kg on route ${corridor.origin_hub_name} -> ${corridor.destination_hub_name} at Uniform P* = ৳${clearingPriceBdt}/kg.`,
      });
    }

    // If an entire (crop, grade, delivery_window) group produced zero trades, record an explicit NO_MATCH summary
    if (corridorMatches.size === 0) {
      const sampleOffer = offerStates[0];
      const sampleBid = bidStates[0];
      const anyFeasibleRoute =
        offerStates.length > 0 &&
        bidStates.length > 0 &&
        offerStates.some((o) =>
          bidStates.some(
            (b) =>
              isHubRouteFeasible(o.hub_id, b.hub_id, b.preferred_origin_hub_id || null, routePolicy)
                .feasible
          )
        );

      poolSummaries.push({
        pool_key: group.groupKey,
        crop_id: group.meta.crop_id,
        crop_name: group.meta.crop_name,
        grade: group.meta.grade,
        delivery_window: group.meta.delivery_window,
        origin_hub_id: sampleOffer?.hub_id || '',
        origin_hub_name: sampleOffer?.hub_name || 'No Offers',
        destination_hub_id: sampleBid?.hub_id || '',
        destination_hub_name: sampleBid?.hub_name || 'No Bids',
        route_type: anyFeasibleRoute ? 'FEASIBLE' : 'NO_FEASIBLE_ROUTE',
        hub_capacity_kg: sampleBid ? (destHubInitialCap.get(sampleBid.hub_id) ?? null) : null,
        p_ref_bdt: cfg.p_ref_bdt,
        f_max_bdt: cfg.f_max_bdt,
        b_min_bdt: cfg.b_min_bdt,
        wholesale_threshold_kg: cfg.wholesale_threshold_kg,
        clearing_rule: clearingRule,
        clearing_price_bdt: null,
        cleared_volume_kg: 0,
        matched_pairs_count: 0,
        status: 'NO_MATCH',
        reason_code:
          offerStates.length === 0 || bidStates.length === 0
            ? 'POOL_ONE_SIDED_LIQUIDITY'
            : !anyFeasibleRoute
            ? 'POOL_NO_FEASIBLE_HUB_ROUTE'
            : 'POOL_NO_PRICE_OVERLAP',
        explanation:
          offerStates.length === 0 || bidStates.length === 0
            ? `Pool did not clear because ${offerStates.length === 0 ? 'farmer offers' : 'buyer bids'} = 0.`
            : !anyFeasibleRoute
            ? `Pool did not clear because no feasible hub route connects submitted origin and destination hubs.`
            : `Pool did not clear because highest buyer ceiling < lowest farmer floor.`,
      });
    }

    // 4. Emit explicit outcomes for every single farmer offer & buyer bid (zero silent drops)
    for (const o of offerStates) {
      const avgPStar =
        o.corridor_prices.length > 0
          ? round2(o.corridor_prices.reduce((a, b) => a + b, 0) / o.corridor_prices.length)
          : null;

      if (o.filled_kg > 0 && o.remaining_kg === 0) {
        allOutcomes.push({
          entity_type: 'FARMER_OFFER',
          ref_id: o.listing_id,
          party_name: o.farmer_name,
          pool_key: `${group.groupKey}::${o.hub_id}`,
          requested_kg: o.requested_kg,
          filled_kg: o.filled_kg,
          unfilled_kg: 0,
          limit_price_bdt: round2(o.asking_price_bdt),
          clearing_price_bdt: avgPStar,
          outcome_status: 'MATCHED',
          reason_code: 'CLEARED_FULL_FILL',
          explanation: `Fully cleared ${o.filled_kg} kg from origin hub ${o.hub_name} at P* = ৳${avgPStar}/kg.`,
        });
      } else if (o.filled_kg > 0 && o.remaining_kg > 0) {
        allOutcomes.push({
          entity_type: 'FARMER_OFFER',
          ref_id: o.listing_id,
          party_name: o.farmer_name,
          pool_key: `${group.groupKey}::${o.hub_id}`,
          requested_kg: o.requested_kg,
          filled_kg: o.filled_kg,
          unfilled_kg: o.remaining_kg,
          limit_price_bdt: round2(o.asking_price_bdt),
          clearing_price_bdt: avgPStar,
          outcome_status: 'PARTIAL_FILL',
          reason_code: 'CLEARED_PARTIAL_BOUNDARY_DEMAND',
          explanation: `Partially filled ${o.filled_kg}/${o.requested_kg} kg from ${o.hub_name} at P* = ৳${avgPStar}/kg; remaining ${o.remaining_kg} kg exceeded eligible buyer demand or destination capacity.`,
        });
      } else {
        const noBids = bidStates.length === 0;
        const routeCompatibleBids = bidStates.filter(
          (b) =>
            isHubRouteFeasible(o.hub_id, b.hub_id, b.preferred_origin_hub_id || null, routePolicy)
              .feasible
        );
        const destCapExhausted =
          routeCompatibleBids.length > 0 &&
          enforceHubCapacity &&
          routeCompatibleBids.every((b) => (destHubRemainingCap.get(b.hub_id) ?? Infinity) <= 0);

        allOutcomes.push({
          entity_type: 'FARMER_OFFER',
          ref_id: o.listing_id,
          party_name: o.farmer_name,
          pool_key: `${group.groupKey}::${o.hub_id}`,
          requested_kg: o.requested_kg,
          filled_kg: 0,
          unfilled_kg: o.requested_kg,
          limit_price_bdt: round2(o.asking_price_bdt),
          clearing_price_bdt: null,
          outcome_status: 'UNMATCHED',
          reason_code: noBids
            ? 'UNMATCHED_NO_BUYER_BIDS'
            : routeCompatibleBids.length === 0
            ? 'UNMATCHED_NO_FEASIBLE_HUB_ROUTE'
            : destCapExhausted
            ? 'UNMATCHED_DEST_HUB_CAPACITY_EXHAUSTED'
            : 'UNMATCHED_ASK_ABOVE_CLEARING_SPREAD',
          explanation: noBids
            ? `Unmatched: No valid wholesale buyer bids for ${group.meta.crop_name} (Grade ${group.meta.grade}).`
            : routeCompatibleBids.length === 0
            ? `Unmatched: No buyer order accepts a feasible route from origin hub ${o.hub_name}.`
            : destCapExhausted
            ? `Unmatched: Receiving capacity at compatible destination hub(s) exhausted.`
            : `Unmatched: Farmer floor ৳${o.asking_price_bdt}/kg exceeded eligible buyer ceiling(s).`,
        });
      }
    }

    for (const b of bidStates) {
      const avgPStar =
        b.corridor_prices.length > 0
          ? round2(b.corridor_prices.reduce((a, c) => a + c, 0) / b.corridor_prices.length)
          : null;

      if (b.filled_kg > 0 && b.remaining_kg === 0) {
        allOutcomes.push({
          entity_type: 'BUYER_BID',
          ref_id: b.order_id,
          party_name: b.buyer_name,
          pool_key: `${group.groupKey}::${b.hub_id}`,
          requested_kg: b.requested_kg,
          filled_kg: b.filled_kg,
          unfilled_kg: 0,
          limit_price_bdt: round2(b.bid_price_bdt),
          clearing_price_bdt: avgPStar,
          outcome_status: 'MATCHED',
          reason_code: 'CLEARED_FULL_FILL',
          explanation: `Fully cleared ${b.filled_kg} kg for delivery at destination hub ${b.hub_name} at P* = ৳${avgPStar}/kg.`,
        });
      } else if (b.filled_kg > 0 && b.remaining_kg > 0) {
        const destCapHit =
          enforceHubCapacity && (destHubRemainingCap.get(b.hub_id) ?? Infinity) === 0;
        allOutcomes.push({
          entity_type: 'BUYER_BID',
          ref_id: b.order_id,
          party_name: b.buyer_name,
          pool_key: `${group.groupKey}::${b.hub_id}`,
          requested_kg: b.requested_kg,
          filled_kg: b.filled_kg,
          unfilled_kg: b.remaining_kg,
          limit_price_bdt: round2(b.bid_price_bdt),
          clearing_price_bdt: avgPStar,
          outcome_status: 'PARTIAL_FILL',
          reason_code: destCapHit
            ? 'CLEARED_PARTIAL_DEST_HUB_CAPACITY'
            : 'CLEARED_PARTIAL_BOUNDARY_SUPPLY',
          explanation: destCapHit
            ? `Partially filled ${b.filled_kg}/${b.requested_kg} kg at P* = ৳${avgPStar}/kg; remaining ${b.remaining_kg} kg stopped by receiving capacity at ${b.hub_name}.`
            : `Partially filled ${b.filled_kg}/${b.requested_kg} kg for ${b.hub_name} at P* = ৳${avgPStar}/kg; remaining ${b.remaining_kg} kg exceeded available supply at or below ceiling ৳${b.bid_price_bdt}/kg.`,
        });
      } else {
        const noOffers = offerStates.length === 0;
        const routeCompatibleOffers = offerStates.filter(
          (o) =>
            isHubRouteFeasible(o.hub_id, b.hub_id, b.preferred_origin_hub_id || null, routePolicy)
              .feasible
        );
        const destCapExhausted =
          enforceHubCapacity && (destHubRemainingCap.get(b.hub_id) ?? Infinity) <= 0;

        allOutcomes.push({
          entity_type: 'BUYER_BID',
          ref_id: b.order_id,
          party_name: b.buyer_name,
          pool_key: `${group.groupKey}::${b.hub_id}`,
          requested_kg: b.requested_kg,
          filled_kg: 0,
          unfilled_kg: b.requested_kg,
          limit_price_bdt: round2(b.bid_price_bdt),
          clearing_price_bdt: null,
          outcome_status: 'UNMATCHED',
          reason_code: noOffers
            ? 'UNMATCHED_NO_FARMER_OFFERS'
            : routeCompatibleOffers.length === 0
            ? 'UNMATCHED_NO_FEASIBLE_HUB_ROUTE'
            : destCapExhausted
            ? 'UNMATCHED_DEST_HUB_CAPACITY_EXHAUSTED'
            : 'UNMATCHED_BID_BELOW_CLEARING_SPREAD',
          explanation: noOffers
            ? `Unmatched: No valid wholesale farmer offers for ${group.meta.crop_name} (Grade ${group.meta.grade}).`
            : routeCompatibleOffers.length === 0
            ? `Unmatched: No farmer offer available on a feasible route into destination hub ${b.hub_name}.`
            : destCapExhausted
            ? `Unmatched: Destination hub ${b.hub_name} receiving capacity (${b.hub_capacity_kg} kg) exhausted.`
            : `Unmatched: Buyer ceiling ৳${b.bid_price_bdt}/kg was below lowest eligible farmer floor.`,
        });
      }
    }
  }

  const totalClearedKg = round3(allTrades.reduce((acc, t) => acc + t.matched_kg, 0));
  const totalClearedValue = allTrades.reduce((acc, t) => acc + t.total_value_bdt, 0);
  const weightedAvgPrice = totalClearedKg > 0 ? round2(totalClearedValue / totalClearedKg) : 0;

  return {
    batch_id: batchId,
    delivery_window: deliveryWindow,
    clearing_rule: clearingRuleOverride || 'MIDPOINT',
    summary: {
      total_offers_evaluated: offers.length,
      total_bids_evaluated: bids.length,
      matched_pools_count: poolSummaries.filter((p) => p.status === 'CLEARED').length,
      total_trades_count: allTrades.length,
      total_cleared_kg: totalClearedKg,
      weighted_avg_clearing_price_bdt: weightedAvgPrice,
      rejected_count: allOutcomes.filter((o) => o.outcome_status === 'REJECTED').length,
      unmatched_count: allOutcomes.filter((o) => o.outcome_status === 'UNMATCHED').length,
      partial_fill_count: allOutcomes.filter((o) => o.outcome_status === 'PARTIAL_FILL').length,
    },
    pool_summaries: poolSummaries,
    trades: allTrades,
    order_outcomes: allOutcomes,
  };
}

module.exports = {
  computeCollarBounds,
  routeAndValidateFarmerOffer,
  validateBuyerOrder,
  isHubRouteFeasible,
  computeUniformClearingPrice,
  runDoubleAuctionBatch,
};