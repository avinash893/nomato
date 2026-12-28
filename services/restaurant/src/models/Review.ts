import mongoose, { Document, Schema } from "mongoose";

export interface IDishRating {
  itemId: string;
  name: string;
  rating: number;
}

export interface IReview extends Document {
  userId: string;
  userName: string;
  userImage?: string;
  restaurantId: string;
  orderId: string;
  rating: number;
  comment: string;
  dishRatings: IDishRating[];
  isVerifiedPurchase: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const DishRatingSchema = new Schema<IDishRating>(
  {
    itemId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
  },
  { _id: false }
);

const ReviewSchema = new Schema<IReview>(
  {
    userId: { type: String, required: true, index: true },
    userName: { type: String, required: true, trim: true },
    userImage: { type: String, default: "" },
    restaurantId: { type: String, required: true, index: true },
    orderId: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: "", maxlength: 500, trim: true },
    dishRatings: { type: [DishRatingSchema], default: [] },
    isVerifiedPurchase: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// One verified review per delivered order per user
ReviewSchema.index({ orderId: 1, userId: 1 }, { unique: true });

export default mongoose.model<IReview>("Review", ReviewSchema);
