import { Connection, Document, Model, Schema } from 'mongoose'

export interface ITraceTrail extends Document {
  endpoint: string
  method: string
  statusCode: number
  timeTakenInMilliseconds: number
  createdAt: Date
  updatedAt: Date
  input: {
    headers: any
    params: any
    query: any
    body: any
  }
  output: {
    headers: any
    body: any
  }
}

const schema = new Schema<ITraceTrail>(
  {
    endpoint: String,
    method: String,
    statusCode: Number,
    timeTakenInMilliseconds: Number,
    input: {
      headers: Schema.Types.Mixed,
      params: Schema.Types.Mixed,
      query: Schema.Types.Mixed,
      body: Schema.Types.Mixed,
    },
    output: {
      headers: Schema.Types.Mixed,
      body: Schema.Types.Mixed,
    },
  },
  {
    autoIndex: true,
    versionKey: false,
    timestamps: true,
  },
)

schema.index({ updatedAt: 1 })
schema.index({ method: 1, statusCode: 1 })
schema.index({ endpoint: 1 })

export default function (DB_CONNECTION: Connection): Model<ITraceTrail> {
  return DB_CONNECTION.model<ITraceTrail>('TraceTrail', schema, 'tracetrail')
}
