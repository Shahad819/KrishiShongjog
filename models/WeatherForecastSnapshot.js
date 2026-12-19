const mongoose = require('mongoose');

const weatherForecastSnapshotSchema = new mongoose.Schema(
  {
    snapshot_id: { type: String, unique: true, required: true },
    region_name: { type: String, required: true },
    district: { type: String, default: '' },
    hub: { type: mongoose.Schema.Types.ObjectId, ref: 'Hub', default: null },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    timezone: { type: String, default: 'Asia/Dhaka' },
    source: { type: String, enum: ['OPEN_METEO', 'SIMULATED_DEMO'], default: 'OPEN_METEO' },
    forecast_start: { type: String, required: true },
    forecast_end: { type: String, required: true },
    fetched_at: { type: Date, default: Date.now },
    summary: {
      avg_temp_c: Number,
      max_temp_c: Number,
      total_precipitation_mm: Number,
      total_rain_mm: Number,
      peak_3h_rain_mm: Number,
      avg_humidity_pct: Number,
      max_wind_gust_kmh: Number,
    },
    sequence_24x4: { type: [[Number]], required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('WeatherForecastSnapshot', weatherForecastSnapshotSchema);