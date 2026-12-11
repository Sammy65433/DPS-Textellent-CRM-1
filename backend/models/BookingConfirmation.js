import mongoose from "mongoose";

const bookingConfirmationSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
    },
    // "<source>:<appointment id>" so tax and realty ids can't collide.
    appointmentId: {
      type: String,
      required: true,
    },
    smsSent: { type: Boolean, default: false },
    emailSent: { type: Boolean, default: false },
  },
  { timestamps: true }
);

bookingConfirmationSchema.index({ userId: 1, appointmentId: 1 }, { unique: true });

export default mongoose.model("BookingConfirmation", bookingConfirmationSchema);
