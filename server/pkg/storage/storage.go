package storage

import istorage "github.com/dlett/blab/server/internal/storage"

type (
	Storage  = istorage.Storage
	S3Config = istorage.S3Config
	S3       = istorage.S3
	Local    = istorage.Local
)

const (
	CacheControlImmutableMedia = istorage.CacheControlImmutableMedia
	CacheControlMutableMedia   = istorage.CacheControlMutableMedia
)

func NewS3(cfg S3Config) *S3                    { return istorage.NewS3(cfg) }
func NewLocal(baseDir, urlPrefix string) *Local { return istorage.NewLocal(baseDir, urlPrefix) }
func CacheControlForKey(key string) string      { return istorage.CacheControlForKey(key) }
