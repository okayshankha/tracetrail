const ITEMS_PER_PAGE = 100

export interface PaginateInputs {
  q?: string
  model: any
  populate?: any
  startIndex?: number
  itemsPerPage?: number
  query?: any
  sort?: any
  projection?: any
}

class PaginationHelperClass {
  async Paginate(inputs: PaginateInputs) {
    const {
      q,
      model,
      populate = null,
      startIndex = 1,
      itemsPerPage = ITEMS_PER_PAGE,
      query = {},
      sort = { _id: 1 },
      projection = {},
    } = inputs

    if (!model) {
      throw new Error('Paginator.Paginate requires a model.')
    }

    const Model = model
    const skipCount = startIndex > 1 ? startIndex - 1 : 0
    const perPage = itemsPerPage > 0 ? itemsPerPage : ITEMS_PER_PAGE

    // Wild card search will be handled by fuzzy-search helper
    if (q) {
      // Get wildcard search query
      const fuzzyQuery = { $text: { $search: q } }
      const fuzzyProjection = { confidence: { $meta: 'textScore' } }
      const fuzzySort = { confidence: { $meta: 'textScore' } }

      Object.assign(query, fuzzyQuery)
      Object.assign(projection, fuzzyProjection)
      Object.assign(sort, fuzzySort)
    }

    const totalItems = await Model.countDocuments(query)

    let items = []
    if (populate) {
      items = await Model.find(query, projection)
        .skip(skipCount)
        .limit(perPage)
        .sort(sort)
        .populate(populate)
        .lean()
    } else {
      items = await Model.find(query, projection)
        .skip(skipCount)
        .limit(perPage)
        .sort(sort)
        .lean()
    }

    return {
      totalItems,
      startIndex: skipCount + 1,
      itemsPerPage: perPage,
      items,
    }
  }
}

// All Done
export const Paginator = new PaginationHelperClass()
