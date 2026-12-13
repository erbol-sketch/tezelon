import { param, query } from 'express-validator';

export const mongoIdParam = (name = 'id') => param(name).isMongoId().withMessage(`${name} must be a valid id`);

export const paginationQuery = [
  query('page').optional().isInt({ min: 1, max: 10000 }).withMessage('page must be a positive integer').toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit must be between 1 and 100').toInt(),
];

/** Гео-параметры запроса. Широта и долгота передаются раздельно, без путаницы с порядком. */
export const geoQuery = ({ required = true, maxRadius = 50_000, defaultRadius = 1000 } = {}) => {
  const lat = query('lat');
  const lng = query('lng');
  return [
    (required ? lat : lat.optional())
      .isFloat({ min: -90, max: 90 })
      .withMessage('lat must be a latitude between -90 and 90')
      .toFloat(),
    (required ? lng : lng.optional())
      .isFloat({ min: -180, max: 180 })
      .withMessage('lng must be a longitude between -180 and 180')
      .toFloat(),
    query('radius')
      .optional()
      .isFloat({ min: 1, max: maxRadius })
      .withMessage(`radius must be between 1 and ${maxRadius} meters`)
      .toFloat(),
    query('radius').default(defaultRadius),
  ];
};
