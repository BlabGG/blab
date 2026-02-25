package storage

import "context"

// Storage abstracts file persistence so deployments can swap between
// local disk and cloud object stores (S3, R2, MinIO, …).
type Storage interface {
	// Save writes data to the given key with the supplied content type.
	Save(ctx context.Context, key string, data []byte, contentType string) error

	// Delete removes the object at key. It is not an error if the key
	// does not exist.
	Delete(ctx context.Context, key string) error

	// URL returns the public URL for the given key.
	URL(key string) string
}
