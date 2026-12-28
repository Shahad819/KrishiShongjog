const mongoose = require('mongoose');
const { Schema } = mongoose;

const allocationSchema = new Schema({
  // Source is an auction BuyerOrder, a confirmed BuyerReservation, or a paid cart order item (source_id only).
  source_type: { type: String, enum: ['BUYER_ORDER', 'BUYER_RESERVATION', 'RETAIL_ORDER'], default: 'BUYER_ORDER' },
  source_id: { type: String, required: true },
  order: { type: Schema.Types.ObjectId, ref: 'BuyerOrder', default: null },
  reservation: { type: Schema.Types.ObjectId, ref: 'BuyerReservation', default: null },
  order_id: { type: String, required: true }, // Human-readable source reference, retained for UI/backwards compatibility.
  buyer_name: { type: String, default: 'Buyer' },
  buyer_user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  crop_name: { type: String, default: '' },
  grade: { type: String, enum: ['A', 'B', 'C', '—'], default: '—' },
  delivery_window: { type: String, default: '' },
  quantity_kg: { type: Number, required: true, min: 0.01 },
  allocated_cost_bdt: { type: Number, required: true, min: 0 },
  delivery_payment_status: { type: String, enum: ['NOT_DUE', 'PENDING', 'PAID', 'FAILED'], default: 'PENDING' },
  delivery_payment_method: { type: String, enum: ['BKASH', 'NAGAD', null], default: null },
  delivery_payment_ref: { type: String, default: '' },
  delivery_paid_at: { type: Date, default: null },
}, { _id: false });

const sharedDeliverySchema = new Schema({
  delivery_id: { type: String, required: true, unique: true },
  status: { type: String, enum: ['PLANNED', 'SCHEDULED', 'IN_TRANSIT', 'CANCELLED', 'COMPLETED'], default: 'PLANNED' },
  origin_hub: { type: Schema.Types.ObjectId, ref: 'Hub', required: true },
  destination_hub: { type: Schema.Types.ObjectId, ref: 'Hub', required: true },
  crop: { type: Schema.Types.ObjectId, ref: 'Crop', required: true },
  grade: { type: String, enum: ['A', 'B', 'C'], required: true },
  delivery_window: { type: String, required: true },
  truck_capacity_kg: { type: Number, required: true },
  total_quantity_kg: { type: Number, required: true },
  distance_km: { type: Number, required: true },
  duration_minutes: { type: Number, required: true },
  base_cost_bdt: { type: Number, required: true },
  per_km_rate_bdt: { type: Number, required: true },
  total_transport_cost_bdt: { type: Number, required: true },
  route_geometry: { type: Schema.Types.Mixed, required: true },
  route_source: { type: String, default: 'OSRM / OpenStreetMap' },
  scheduled_start_at: { type: Date, default: null },
  estimated_duration_minutes: { type: Number, default: null, min: 0 },
  delivery_started_at: { type: Date, default: null },
  estimated_arrival_at: { type: Date, default: null },
  started_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  allocations: { type: [allocationSchema], required: true },
  created_by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

sharedDeliverySchema.index({ status: 1, createdAt: -1 });
sharedDeliverySchema.index({ 'allocations.buyer_user': 1, status: 1 });
module.exports = mongoose.model('SharedDelivery', sharedDeliverySchema);
